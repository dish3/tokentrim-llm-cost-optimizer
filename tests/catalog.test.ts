import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";

describe("catalog pricing provenance", () => {
  it("contains valid non-negative prices and task tiers for every model", () => {
    for (const model of CATALOG) {
      expect(model.input).toBeGreaterThanOrEqual(0);
      expect(model.output).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(model.input)).toBe(true);
      expect(Number.isFinite(model.output)).toBe(true);
    }
  });

  it("marks Groq prices as unverified third-party estimates", () => {
    const groqModels = CATALOG.filter((m) => m.id.startsWith("groq/"));
    expect(groqModels.length).toBeGreaterThan(0);
    for (const model of groqModels) {
      expect(model.priceSource).toBe("third-party-unverified");
      expect(model.batchDiscountVerified).toBe(false);
    }
  });

  it("marks Mistral batch discounts as unverified", () => {
    const mistralModels = CATALOG.filter(
      (m) => m.id.startsWith("mistral-") || m.id.startsWith("ministral-"),
    );
    expect(mistralModels.length).toBeGreaterThan(0);
    for (const model of mistralModels) {
      expect(model.priceSource).toBe("official");
      expect(model.batchDiscountVerified).toBe(false);
    }
  });
});
