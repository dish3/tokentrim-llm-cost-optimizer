import { z } from "zod";
import { CATALOG } from "../../../src/catalog";
import { allow, isDbConfigured } from "../../../src/db";
import {
  calculateActualCostMicroUsd,
  estimateWorstCaseCostMicroUsd,
  reconcileGeminiBudget,
  reserveGeminiBudget,
  resolveGeminiModel,
} from "../../../src/gemini-budget";
import { parseIntake } from "../../../src/intake";
import { QUALITIES, TASKS } from "../../../src/types";

const MAX_BODY_BYTES = 4096;
const MAX_OUTPUT_TOKENS = 2000;

const fail = (status: number, error = "intake unavailable") => Response.json({ error }, { status });

const geminiResponseSchema = z.object({
  candidates: z.array(
    z.object({
      content: z.object({
        parts: z.array(z.object({ text: z.string().min(1) })).min(1),
      }),
    }),
  ).min(1),
  usageMetadata: z.unknown().optional(),
});

export async function POST(req: Request) {
  const { GEMINI_API_KEY: key, GEMINI_MODEL: rawModel } = process.env;
  if (!key || !rawModel) {
    return fail(503, "AI intake is not configured on the server. Please fill in the form below.");
  }
  const pricing = resolveGeminiModel(rawModel);
  if (!pricing) {
    return fail(503, "Configured Gemini model is unsupported or lacks documented pricing.");
  }
  if (!isDbConfigured()) {
    return fail(503, "AI intake rate limiting is not configured on the server. Please fill in the form below.");
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return fail(413, "Request payload is too large.");
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return fail(400, "Invalid request body.");
  }
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return fail(413, "Request payload is too large.");
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return fail(400, "Request body must be valid JSON.");
  }

  const text =
    typeof parsedBody === "object" && parsedBody !== null && !Array.isArray(parsedBody)
      ? (parsedBody as { text?: unknown }).text
      : undefined;
  if (typeof text !== "string" || text.trim().length === 0 || text.length > 1000) {
    return fail(400, "Please provide a description between 1 and 1,000 characters.");
  }

  // Per-IP and global request counter (not a spend cap). Fails closed if DB is down.
  if (!(await allow(req, "intake", 5, 100))) {
    return fail(429, "AI intake limit reached or temporarily unavailable. Please fill in the form below.");
  }

  const system = `Turn the description into JSON {"lines":[{modelId,requests,inputTokens,outputTokens,task,quality,prefixShare,batchShare,inferred}]}.
modelId: one of ${CATALOG.map((m) => m.id)}. task: one of ${TASKS}. quality: one of ${QUALITIES}.
requests are per month. Shares are 0 to 1. Estimate missing values and list their field names in inferred.`;

  const reservedMicroUsd = estimateWorstCaseCostMicroUsd(
    text.length,
    system.length,
    MAX_OUTPUT_TOKENS,
    pricing,
  );
  if (!(await reserveGeminiBudget(reservedMicroUsd))) {
    return fail(429, "Daily AI intake budget reached or temporarily unavailable. Please fill in the form below.");
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${pricing.modelId}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: MAX_OUTPUT_TOKENS },
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!res.ok) return fail(502);

    const payload = await res.json().catch(() => null);
    const validated = geminiResponseSchema.safeParse(payload);
    if (!validated.success) return fail(502);

    const actualMicroUsd = calculateActualCostMicroUsd(validated.data.usageMetadata, pricing);
    await reconcileGeminiBudget(reservedMicroUsd, actualMicroUsd);

    const data = parseIntake(validated.data.candidates[0].content.parts[0].text);
    const known = data?.lines.every((l) => CATALOG.some((m) => m.id === l.modelId));
    return data && known ? Response.json(data) : fail(502);
  } catch {
    // Keep conservative reservation on failed/timed-out requests so concurrent failures cannot breach the $5 cap.
    return fail(502);
  }
}
