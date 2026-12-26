import { describe, expect, it } from "vitest";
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
    expect(r.levers.caching).toBeLessThan(1000); // priced on the new mix, not on "big"
  });
  it("invents no savings for an efficient setup", () => {
    const r = analyseLine({ ...line, modelId: "small", quality: "cheapest" }, catalog);
    expect(r.spend - r.optimisedSpend).toBeCloseTo(0);
  });
  it("rejects unknown models", () => {
    expect(() => analyseLine({ ...line, modelId: "x" }, catalog)).toThrow();
  });
});
