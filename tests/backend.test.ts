import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as intakePost } from "../app/api/intake/route";
import { POST as reportPost } from "../app/api/report/route";
import { allow } from "../src/db";
import {
  DAILY_GEMINI_BUDGET_MICROUSD,
  GEMINI_BUDGET_KEY,
  calculateActualCostMicroUsd,
  estimateWorstCaseCostMicroUsd,
  reconcileGeminiBudget,
  reserveGeminiBudget,
  resolveGeminiModel,
} from "../src/gemini-budget";
import { loadReport } from "../src/report";

const ORIGINAL_ENV = { ...process.env };

function setConfiguredEnv(overrides: Record<string, string | undefined> = {}) {
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.GEMINI_MODEL = "gemini-4-hydrogen";
  process.env.SITE_URL = "https://tokentrim.test";
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  setConfiguredEnv();
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
});

describe("Supabase permissions and rate limiting", () => {
  it("grants execute on public.bump and budget RPCs to service_role and revokes public/anon/authenticated", () => {
    const schema = readFileSync(resolve(process.cwd(), "supabase/schema.sql"), "utf8");
    expect(schema).toMatch(/revoke all on function public\.bump\(text,\s*int\) from public,\s*anon,\s*authenticated;/i);
    expect(schema).toMatch(/grant execute on function public\.bump\(text,\s*int\) to service_role;/i);
    expect(schema).toMatch(/grant execute on function public\.reserve_budget\(text,\s*int,\s*int\) to service_role;/i);
    expect(schema).toMatch(/grant execute on function public\.reconcile_budget\(text,\s*int\) to service_role;/i);
  });

  it("handles allowed, denied, non-boolean, and erroring rate-limit responses safely", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return jsonResponse(true);
      }),
    );
    const req = new Request("https://tokentrim.test/api/intake", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(await allow(req, "intake", 5, 100)).toBe(true);
    expect(calls).toHaveLength(2);

    // Denied on per-IP check: stops before global check.
    calls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls.push("bump");
        return jsonResponse(false);
      }),
    );
    expect(await allow(req, "intake", 5, 100)).toBe(false);
    expect(calls).toHaveLength(1);

    // Non-boolean payload fails closed.
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true })));
    expect(await allow(req, "intake", 5, 100)).toBe(false);

    // Database HTTP error or network error fails closed.
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: "forbidden" }, 403)));
    expect(await allow(req, "intake", 5, 100)).toBe(false);

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("db down");
    }));
    expect(await allow(req, "intake", 5, 100)).toBe(false);
  });
});

describe("Gemini $5/day spend cap", () => {
  it("resolves only documented official Gemini models and calculates conservative and actual costs", () => {
    const pricing = resolveGeminiModel("gemini-4-hydrogen");
    expect(pricing).toEqual({ modelId: "gemini-4-hydrogen", inputPer1M: 1.5, outputPer1M: 7.5 });
    expect(resolveGeminiModel("models/gemini-3.1-flash-lite")?.modelId).toBe("gemini-3.1-flash-lite");
    expect(resolveGeminiModel("unknown-model")).toBeNull();
    expect(resolveGeminiModel("../evil")).toBeNull();

    const reserved = estimateWorstCaseCostMicroUsd(100, 300, 2000, pricing!);
    // (100 + 300 + 256) * 1.5 + 2000 * 7.5 = 984 + 15000 = 15984 microUSD
    expect(reserved).toBe(15984);

    // Includes thoughtsTokenCount at output rate.
    const actual = calculateActualCostMicroUsd(
      { promptTokenCount: 200, candidatesTokenCount: 100, thoughtsTokenCount: 50, totalTokenCount: 350 },
      pricing!,
    );
    // 200 * 1.5 + 150 * 7.5 = 300 + 1125 = 1425 microUSD
    expect(actual).toBe(1425);
    expect(calculateActualCostMicroUsd(null, pricing!)).toBeNull();
  });

  it("allows intake below the daily budget and reconciles actual token usage", async () => {
    const rpcCalls: { path: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/rest/v1/rpc/")) {
          const path = url.split("/rest/v1/")[1];
          const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          rpcCalls.push({ path, body });
          if (path === "rpc/bump" || path === "rpc/reserve_budget") return jsonResponse(true);
          if (path === "rpc/reconcile_budget") return jsonResponse(1425);
        }
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          return jsonResponse({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: [
                          {
                            modelId: "gpt-6.3-astra",
                            requests: 10000,
                            inputTokens: 500,
                            outputTokens: 200,
                            task: "chat",
                            quality: "good",
                            prefixShare: 0.2,
                            batchShare: 0,
                            inferred: ["outputTokens"],
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 100, totalTokenCount: 300 },
          });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const res = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "Support chat with 10k requests a month" }),
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.lines).toHaveLength(1);

    const reserveCall = rpcCalls.find((c) => c.path === "rpc/reserve_budget");
    const reconcileCall = rpcCalls.find((c) => c.path === "rpc/reconcile_budget");
    expect(reserveCall).toBeDefined();
    expect(reserveCall?.body.k).toBe(GEMINI_BUDGET_KEY);
    expect(reserveCall?.body.cap).toBe(DAILY_GEMINI_BUDGET_MICROUSD);
    const reservedAmount = Number(reserveCall?.body.amount);
    // 200 * 1.5 + 100 * 7.5 = 1050 microUSD
    expect(reconcileCall?.body.delta).toBe(1050 - reservedAmount);
  });

  it("rejects intake before calling Gemini when daily budget is exhausted", async () => {
    let geminiCalled = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/rpc/bump")) return jsonResponse(true);
        if (url.endsWith("/rpc/reserve_budget")) return jsonResponse(false);
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          geminiCalled = true;
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const res = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "Support bot" }),
      }),
    );
    expect(res.status).toBe(429);
    expect(geminiCalled).toBe(false);
  });

  it("prevents concurrent reservations from exceeding the $5/day cap", async () => {
    let spentMicroUsd = 4_950_000; // $4.95 already used today
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/rpc/reserve_budget")) {
          const { amount, cap } = JSON.parse(String(init?.body ?? "{}")) as {
            amount: number;
            cap: number;
          };
          if (spentMicroUsd + amount <= cap) {
            spentMicroUsd += amount;
            return jsonResponse(true);
          }
          return jsonResponse(false);
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    // Each reservation is $0.02 (20,000 microUSD); only 2 of 10 concurrent requests fit in remaining $0.05.
    const results = await Promise.all(
      Array.from({ length: 10 }, () => reserveGeminiBudget(20_000, DAILY_GEMINI_BUDGET_MICROUSD)),
    );
    expect(results.filter(Boolean)).toHaveLength(2);
    expect(spentMicroUsd).toBe(4_990_000);
    expect(spentMicroUsd).toBeLessThanOrEqual(DAILY_GEMINI_BUDGET_MICROUSD);
  });

  it("keeps conservative reservation on Gemini API failure or missing usageMetadata", async () => {
    const reconcileCalls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/rpc/bump") || url.endsWith("/rpc/reserve_budget")) return jsonResponse(true);
        if (url.endsWith("/rpc/reconcile_budget")) {
          reconcileCalls.push(JSON.parse(String(init?.body ?? "{}")));
          return jsonResponse(0);
        }
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          return jsonResponse({ error: "upstream error" }, 500);
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const res = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "Support bot" }),
      }),
    );
    expect(res.status).toBe(502);
    expect(reconcileCalls).toHaveLength(0);

    await reconcileGeminiBudget(20_000, null);
    expect(reconcileCalls).toHaveLength(0);
  });

  it("fails closed when the database errors during rate limiting or budget reservation", async () => {
    let geminiCalled = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          geminiCalled = true;
        }
        throw new Error("database connection failed");
      }),
    );

    const res = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "Support bot" }),
      }),
    );
    expect(res.status).toBe(429);
    expect(geminiCalled).toBe(false);
  });
});

describe("API robustness and public report privacy", () => {
  it("rejects oversized intake payloads before calling Gemini and rejects unsupported models", async () => {
    let fetched = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        fetched = true;
        return jsonResponse(true);
      }),
    );

    const tooBig = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "x".repeat(5000) }),
      }),
    );
    expect(tooBig.status).toBe(413);
    expect(fetched).toBe(false);

    process.env.GEMINI_MODEL = "unpriced-gemini-custom";
    const unsupported = await intakePost(
      new Request("https://tokentrim.test/api/intake", {
        method: "POST",
        body: JSON.stringify({ text: "Support bot" }),
      }),
    );
    expect(unsupported.status).toBe(503);
    expect(fetched).toBe(false);
  });

  it("saves the report once without throwing 500 when Resend fails or times out", async () => {
    setConfiguredEnv({ RESEND_API_KEY: "re_test_key", EMAIL_FROM: "reports@tokentrim.test" });
    let reportInserts = 0;
    let resendHadSignal = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/rpc/bump")) return jsonResponse(true);
        if (url.endsWith("/rest/v1/reports")) {
          reportInserts += 1;
          return jsonResponse([{ id: "11111111-1111-4111-8111-111111111111" }]);
        }
        if (url.endsWith("/rest/v1/leads")) return jsonResponse([{ id: 1 }]);
        if (url === "https://api.resend.com/emails") {
          resendHadSignal = Boolean(init?.signal);
          throw new Error("Resend timeout");
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const res = await reportPost(
      new Request("https://tokentrim.test/api/report", {
        method: "POST",
        body: JSON.stringify({
          contact: { email: "founder@example.com", company: "Acme" },
          lines: [
            {
              modelId: "gpt-6.3-astra",
              requests: 1000,
              inputTokens: 500,
              outputTokens: 100,
              task: "chat",
              quality: "good",
              prefixShare: 0,
              batchShare: 0,
              inferred: [],
            },
          ],
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(reportInserts).toBe(1);
    expect(resendHadSignal).toBe(true);
    const body = await res.json();
    expect(body).toEqual({
      url: "https://tokentrim.test/r/11111111-1111-4111-8111-111111111111",
      emailed: false,
    });
    expect(JSON.stringify(body)).not.toContain("founder@example.com");
    expect(JSON.stringify(body)).not.toContain("Acme");
  });

  it("public report loader queries only reports.lines and never exposes lead email or company info", async () => {
    const queriedPaths: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        queriedPaths.push(url);
        return jsonResponse([
          {
            email: "secret@example.com",
            company: "Secret Corp",
            lines: [
              {
                modelId: "gpt-6.3-astra",
                requests: 1000,
                inputTokens: 500,
                outputTokens: 100,
                task: "chat",
                quality: "good",
                prefixShare: 0,
                batchShare: 0,
              },
            ],
          },
        ]);
      }),
    );

    const report = await loadReport("11111111-1111-4111-8111-111111111111");
    expect(report).not.toBeNull();
    expect(queriedPaths).toEqual([
      "https://example.supabase.co/rest/v1/reports?id=eq.11111111-1111-4111-8111-111111111111&select=lines",
    ]);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain("secret@example.com");
    expect(serialized).not.toContain("Secret Corp");
  });
});
