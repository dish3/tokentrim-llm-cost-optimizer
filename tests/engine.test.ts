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

  it("excludes unverified batch discounts from confirmed spend, levers, and annual savings", () => {
    const unverifiedBatchOnly = [
      { ...model("unverified-batch", 1, 4, 2), batchDiscount: 0.5, batchDiscountVerified: false },
    ];
    const r = analyseLine(
      {
        modelId: "unverified-batch",
        requests: 1_000_000,
        inputTokens: 1000,
        outputTokens: 100,
        task: "chat",
        quality: "good",
        prefixShare: 0.5,
        batchShare: 0.8,
      },
      unverifiedBatchOnly,
    );
    expect(r.spend).toBeCloseTo(1400);
    expect(r.levers.caching).toBeCloseTo(405);
    expect(r.levers.batch).toBe(0);
    expect(r.optimisedSpend).toBeCloseTo(995);
    expect(r.estimatedOptimisedSpend).toBeCloseTo(597);
    expect(r.unverifiedBatchExtra).toBeCloseTo(398);
    expect((r.spend - r.optimisedSpend) * 12).toBeCloseTo(405 * 12);
  });

  it("prevents unverified Mistral batch discounts from inflating primary savings in CATALOG", () => {
    const base: Line = {
      modelId: "gpt-6.3-astra",
      requests: 40_000,
      inputTokens: 1500,
      outputTokens: 300,
      task: "chat",
      quality: "good",
      prefixShare: 0.5,
      batchShare: 0,
    };
    const noBatch = analyseLine(base, CATALOG);
    const withUnverifiedBatch = analyseLine({ ...base, batchShare: 1 }, CATALOG);

    expect(withUnverifiedBatch.model.id).toBe("mistral-small-4");
    expect(withUnverifiedBatch.levers.caching).toBe(0);
    expect(withUnverifiedBatch.levers.batch).toBe(0);
    expect(withUnverifiedBatch.optimisedSpend).toBeCloseTo(noBatch.optimisedSpend);
    expect(withUnverifiedBatch.optimisedSpend).toBeCloseTo(16.2);
    expect(withUnverifiedBatch.unverifiedCacheExtra).toBe(0);
    expect(withUnverifiedBatch.unverifiedBatchExtra).toBeCloseTo(8.1);
    expect(withUnverifiedBatch.estimatedOptimisedSpend).toBeCloseTo(8.1);
    expect(withUnverifiedBatch.hasUnverifiedPricing).toBe(false);
  });

  it("excludes unverified cache discounts from verified savings while verified cache discounts still work", () => {
    const unverifiedCacheCatalog = [
      {
        ...model("unverified-cache", 1, 4, 2),
        batchDiscount: 0,
        verification: {
          basePricesVerified: true,
          cacheReadVerified: false,
          cacheWriteVerified: false,
          batchDiscountVerified: true,
        },
      },
    ];
    const unverified = analyseLine(
      {
        modelId: "unverified-cache",
        requests: 1_000_000,
        inputTokens: 1000,
        outputTokens: 100,
        task: "chat",
        quality: "good",
        prefixShare: 0.8,
        batchShare: 0,
      },
      unverifiedCacheCatalog,
    );
    // spend = 1000*1 + 100*4 = 1400; verified caching excluded -> optimisedSpend = 1400, levers.caching = 0
    expect(unverified.spend).toBeCloseTo(1400);
    expect(unverified.levers.caching).toBe(0);
    expect(unverified.optimisedSpend).toBeCloseTo(1400);
    // unverified cache: 0.2*1 + 0.8*(0.9*0.1 + 0.1*1) = 0.2 + 0.152 = 0.352 -> 352 + 400 = 752
    expect(unverified.estimatedOptimisedSpend).toBeCloseTo(752);
    expect(unverified.unverifiedCacheExtra).toBeCloseTo(648);

    // Verified cache on Groq GPT-OSS 120B (official input $0.33, cached $0.17, output $0.71, batch unverified)
    const ossOnly = CATALOG.filter((m) => m.id === "groq/gpt-oss-120b");
    const verifiedCache = analyseLine(
      {
        modelId: "groq/gpt-oss-120b",
        requests: 1_000_000,
        inputTokens: 1000,
        outputTokens: 100,
        task: "chat",
        quality: "good",
        prefixShare: 0.5,
        batchShare: 0.5,
      },
      ossOnly,
    );
    // spend = 330 + 71 = 401; blended input = 0.5*0.33 + 0.5*(0.9*0.17 + 0.1*0.33) = 0.258 -> 258 + 71 = 329
    expect(verifiedCache.spend).toBeCloseTo(401);
    expect(verifiedCache.levers.caching).toBeCloseTo(72);
    expect(verifiedCache.levers.batch).toBe(0);
    expect(verifiedCache.optimisedSpend).toBeCloseTo(329);
    expect(verifiedCache.unverifiedCacheExtra).toBe(0);
    expect(verifiedCache.unverifiedBatchExtra).toBeCloseTo(329 * 0.25);
    expect(verifiedCache.hasUnverifiedPricing).toBe(false);
  });

  it("keeps multiple unverified levers separate without double-counting or contaminating verified savings", () => {
    const bothUnverified = [
      {
        ...model("both-unverified", 2, 8, 2),
        cacheRead: 0.2,
        batchDiscount: 0.5,
        priceSource: "third-party-unverified" as const,
        verification: {
          basePricesVerified: false,
          cacheReadVerified: false,
          cacheWriteVerified: false,
          batchDiscountVerified: false,
        },
      },
    ];
    const r = analyseLine(
      {
        modelId: "both-unverified",
        requests: 1_000_000,
        inputTokens: 1000,
        outputTokens: 100,
        task: "chat",
        quality: "good",
        prefixShare: 0.5,
        batchShare: 0.4,
      },
      bothUnverified,
    );
    // spend = 2000 + 800 = 2800; verified caching=0, verified batch=0
    expect(r.spend).toBeCloseTo(2800);
    expect(r.levers).toEqual({ downgrade: 0, routing: 0, caching: 0, batch: 0 });
    expect(r.optimisedSpend).toBeCloseTo(2800);
    expect(r.hasUnverifiedPricing).toBe(true);
    // unverified caching: blended = 1.19 -> 1190 + 800 = 1990 -> unverifiedCacheExtra = 810
    expect(r.unverifiedCacheExtra).toBeCloseTo(810);
    // unverified batch applied sequentially after caching: 1990 * (1 - 0.4*0.5) = 1592 -> unverifiedBatchExtra = 398
    expect(r.unverifiedBatchExtra).toBeCloseTo(398);
    expect(r.estimatedOptimisedSpend).toBeCloseTo(1592);
    expect(r.optimisedSpend - r.unverifiedCacheExtra - r.unverifiedBatchExtra).toBeCloseTo(
      r.estimatedOptimisedSpend,
    );
  });

  it("prevents unverified batch discounts from outranking verified batch models", () => {
    const r = analyseLine(
      {
        modelId: "gpt-6.3-astra",
        requests: 1_000_000,
        inputTokens: 1000,
        outputTokens: 100,
        task: "chat",
        quality: "cheapest",
        prefixShare: 0,
        batchShare: 1,
      },
      CATALOG,
    );
    expect(r.model.id).toBe("gpt-6-luna");
    expect(r.optimisedSpend).toBeCloseTo(75);
    expect(r.levers.batch).toBeCloseTo(75);
    expect(r.unverifiedBatchExtra).toBe(0);
    expect(r.hasUnverifiedPricing).toBe(false);
  });

  it("preserves DeepSeek zero-batch behavior and flags Groq unverified pricing", () => {
    const deepseekOnly = CATALOG.filter((m) => m.id === "deepseek-v4-pro");
    const ds = analyseLine(
      {
        modelId: "deepseek-v4-pro",
        requests: 100_000,
        inputTokens: 1000,
        outputTokens: 200,
        task: "chat",
        quality: "frontier",
        prefixShare: 0,
        batchShare: 1,
      },
      deepseekOnly,
    );
    expect(ds.levers.batch).toBe(0);
    expect(ds.unverifiedBatchExtra).toBe(0);

    const groq = analyseLine(
      {
        modelId: "groq/qwen3.8-27b",
        requests: 40_000,
        inputTokens: 1500,
        outputTokens: 300,
        task: "chat",
        quality: "good",
        prefixShare: 0.5,
        batchShare: 0.5,
      },
      CATALOG,
    );
    expect(groq.hasUnverifiedPricing).toBe(true);
    expect(groq.levers.batch).toBe(0);
    expect(groq.unverifiedBatchExtra).toBeGreaterThan(0);
  });
});
