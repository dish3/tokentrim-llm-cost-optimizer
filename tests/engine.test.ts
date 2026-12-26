import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";
import { analyseLine } from "../src/engine";
import type { Line, Model, Tier } from "../src/types";

// Fixture prices, not real ones.
const model = (id: string, input: number, output: number, tier: Tier): Model => ({
  id, input, output, cacheRead: input / 10, batchDiscount: 0.5,
  tiers: { chat: tier, extraction: tier, summarisation: tier, code: tier, rag: tier, agentic: tier },
});
const catalog = [model("big", 10, 30, 3), model("mid", 2, 8, 2), model("small", 0.2, 0.8, 1)];
const line: Line = {
  modelId: "big", requests: 1_000_000, inputTokens: 1000, outputTokens: 100,
  task: "chat", quality: "frontier", prefixShare: 0, batchShare: 0,
};

describe("analyseLine", () => {
  it("computes current spend", () => {
    expect(analyseLine(line, catalog).spend).toBeCloseTo(13000);
  });
  it("keeps frontier work on a frontier model", () => {
    expect(analyseLine(line, catalog).model.id).toBe("big");
  });
  it("downgrades when cheapest is fine", () => {
    expect(analyseLine({ ...line, quality: "cheapest" }, catalog).model.id).toBe("small");
  });
  it("does not double-count levers", () => {
    const r = analyseLine({ ...line, quality: "good", prefixShare: 0.8, batchShare: 0.5 }, catalog);
    const total = Object.values(r.levers).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(r.spend - r.optimisedSpend);
    expect(r.levers.caching).toBeLessThan(2000); // priced on "mid" (1296), not on "big" (6480)
  });
  it("never routes good-quality workloads to a basic (tier 1) model", () => {
    const r = analyseLine({ ...line, quality: "good" }, catalog);
    expect(r.model.tiers[line.task]).toBeGreaterThanOrEqual(2);
    expect(r.routedTo).toBeUndefined();
    expect(r.levers.routing).toBe(0);

    const real = analyseLine(
      {
        modelId: "groq/qwen3.8-27b",
        requests: 40_000,
        inputTokens: 1500,
        outputTokens: 300,
        task: "chat",
        quality: "good",
        prefixShare: 0.5,
        batchShare: 0,
      },
      CATALOG,
    );
    expect(real.model.tiers.chat).toBeGreaterThanOrEqual(2);
    if (real.routedTo) {
      expect(real.routedTo.tiers.chat).toBeGreaterThanOrEqual(2);
    }
  });
  it("invents no savings for an efficient setup", () => {
    const r = analyseLine({ ...line, modelId: "small", quality: "cheapest" }, catalog);
    expect(r.spend - r.optimisedSpend).toBeCloseTo(0);
  });
  it("rejects unknown models", () => {
    expect(() => analyseLine({ ...line, modelId: "x" }, catalog)).toThrow();
  });
  it("handles zero-volume workloads safely without inventing spend or savings", () => {
    const zeroReq = analyseLine({ ...line, requests: 0 }, catalog);
    expect(zeroReq.spend).toBe(0);
    expect(zeroReq.optimisedSpend).toBe(0);
    expect(zeroReq.commitmentExtra).toBe(0);
    expect(zeroReq.levers).toEqual({ downgrade: 0, routing: 0, caching: 0, batch: 0 });

    const zeroTokens = analyseLine({ ...line, inputTokens: 0, outputTokens: 0 }, catalog);
    expect(zeroTokens.spend).toBe(0);
    expect(zeroTokens.optimisedSpend).toBe(0);
    expect(zeroTokens.levers).toEqual({ downgrade: 0, routing: 0, caching: 0, batch: 0 });
  });
  it("rejects negative, non-finite, and out-of-range share inputs", () => {
    expect(() => analyseLine({ ...line, requests: -1 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, inputTokens: -10 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, outputTokens: -10 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, requests: Number.NaN }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, inputTokens: Number.POSITIVE_INFINITY }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, prefixShare: -0.1 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, prefixShare: 1.1 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, batchShare: -0.1 }, catalog)).toThrow();
    expect(() => analyseLine({ ...line, batchShare: 1.5 }, catalog)).toThrow();
  });
  it("reconciles lever breakdown with spend minus optimisedSpend and keeps commitment separate", () => {
    const r = analyseLine({ ...line, quality: "good", prefixShare: 0.5, batchShare: 0.4 }, catalog);
    // spend on big: 1M * (1000*10 + 100*30) / 1e6 = 13,000
    expect(r.spend).toBeCloseTo(13000);
    // downgrade to mid: 1M * (1000*2 + 100*8) / 1e6 = 2,800 -> saving 10,200
    expect(r.levers.downgrade).toBeCloseTo(10200);
    // routing is 0 because small (tier 1) does not meet quality "good" (tier 2)
    expect(r.levers.routing).toBe(0);
    // caching on mid (0.9 hit at 10% input, 0.1 miss at 100%, prefixShare 0.5 -> blended input = 0.595x):
    // mid input: 2000 -> 1190, output 800 => 1990 -> caching saving = 2800 - 1990 = 810
    expect(r.levers.caching).toBeCloseTo(810);
    // batch 40% * 50% = 20% off remaining 1990 => 1592 -> batch saving = 398
    expect(r.levers.batch).toBeCloseTo(398);
    expect(r.optimisedSpend).toBeCloseTo(1592);
    // total levers reconcile exactly with spend - optimisedSpend (commitmentExtra not included)
    const leverSum = r.levers.downgrade + r.levers.routing + r.levers.caching + r.levers.batch;
    expect(leverSum).toBeCloseTo(r.spend - r.optimisedSpend);
    expect(r.commitmentExtra).toBeCloseTo(r.optimisedSpend * 0.2);
  });
});
