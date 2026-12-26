import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";

describe("catalog pricing provenance", () => {
  it("contains valid non-negative prices and independent verification metadata for every model", () => {
    for (const model of CATALOG) {
      expect(model.input).toBeGreaterThanOrEqual(0);
      expect(model.output).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(model.input)).toBe(true);
      expect(Number.isFinite(model.output)).toBe(true);
      expect(model.verification).toBeDefined();
    }
  });

  it("removes Mistral Small 4 unverified cached-input discount and keeps Mistral batch unverified", () => {
    const small4 = CATALOG.find((m) => m.id === "mistral-small-4");
    expect(small4).toBeDefined();
    expect(small4?.cacheRead).toBeUndefined();
    expect(small4?.verification).toEqual({
      basePricesVerified: true,
      cacheReadVerified: false,
      cacheWriteVerified: false,
      batchDiscountVerified: false,
    });

    const mistralModels = CATALOG.filter(
      (m) => m.id.startsWith("mistral-") || m.id.startsWith("ministral-"),
    );
    expect(mistralModels.length).toBeGreaterThan(0);
    for (const model of mistralModels) {
      expect(model.priceSource).toBe("official");
      expect(model.verification?.basePricesVerified).toBe(true);
      expect(model.verification?.batchDiscountVerified).toBe(false);
    }
  });

  it("uses official Groq GPT-OSS 120B pricing and keeps unverified Groq models marked", () => {
    const oss120b = CATALOG.find((m) => m.id === "groq/gpt-oss-120b");
    expect(oss120b).toBeDefined();
    expect(oss120b?.input).toBe(0.33);
    expect(oss120b?.cacheRead).toBe(0.17);
    expect(oss120b?.output).toBe(0.71);
    expect(oss120b?.priceSource).toBe("official");
    expect(oss120b?.verification).toEqual({
      basePricesVerified: true,
      cacheReadVerified: true,
      cacheWriteVerified: true,
      batchDiscountVerified: false,
    });

    for (const id of ["groq/qwen3.8-27b", "groq/gpt-oss-20b"]) {
      const model = CATALOG.find((m) => m.id === id);
      expect(model?.priceSource).toBe("third-party-unverified");
      expect(model?.verification).toEqual({
        basePricesVerified: false,
        cacheReadVerified: false,
        cacheWriteVerified: false,
        batchDiscountVerified: false,
      });
    }
  });
});
