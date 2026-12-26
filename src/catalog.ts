import { TASKS, type Model, type PriceSource, type PriceVerification, type Task, type Tier } from "./types";

// USD per 1M tokens, standard tier, short context. Sources: PRICING_SOURCES.md
export const SAMPLE_PRICES: boolean = false;

interface ModelOptions {
  cacheRead?: number;
  cacheWrite?: number;
  batchDiscount?: number;
  priceSource?: PriceSource;
  verification?: Partial<PriceVerification>;
}

const m = (
  id: string,
  input: number,
  output: number,
  tier: Tier,
  options: ModelOptions = {},
): Model => {
  const {
    cacheRead,
    cacheWrite,
    batchDiscount = 0.5,
    priceSource = "official",
    verification: partialVerification,
  } = options;
  const isOfficial = priceSource === "official";
  const verification: PriceVerification = {
    basePricesVerified: partialVerification?.basePricesVerified ?? isOfficial,
    cacheReadVerified: partialVerification?.cacheReadVerified ?? (isOfficial && cacheRead !== undefined),
    cacheWriteVerified: partialVerification?.cacheWriteVerified ?? (isOfficial && cacheRead !== undefined),
    batchDiscountVerified: partialVerification?.batchDiscountVerified ?? isOfficial,
  };
  return {
    id,
    input,
    output,
    cacheRead,
    cacheWrite,
    batchDiscount,
    priceSource,
    verification,
    batchDiscountVerified: verification.batchDiscountVerified,
    tiers: Object.fromEntries(TASKS.map((t) => [t, tier])) as Record<Task, Tier>,
  };
};

export const CATALOG: Model[] = [
  m("gpt-6.3-astra", 8, 40, 3, { cacheRead: 0.4, cacheWrite: 10 }),
  m("gpt-6.2-sol", 2, 10, 2, { cacheRead: 0.1, cacheWrite: 2.5 }),
  m("gpt-6-luna", 0.1, 0.5, 1, { cacheRead: 0.01, cacheWrite: 0.125 }),
  m("claude-opus-5-6", 4, 20, 3, { cacheRead: 0.2, cacheWrite: 5 }),
  m("claude-sonnet-5-6", 2, 10, 2, { cacheRead: 0.1, cacheWrite: 2.5 }),
  m("claude-haiku-5-5", 0.1, 0.5, 1, { cacheRead: 0.01, cacheWrite: 0.125 }), // prompts up to 100k tokens
  m("gemini-4-carbon", 4, 20, 3, { cacheRead: 0.2 }),
  m("gemini-4-hydrogen", 1.5, 7.5, 2, { cacheRead: 0.075 }),
  m("gemini-3.1-flash-lite", 0.25, 1.5, 1, { cacheRead: 0.025 }),
  // Mistral: base list prices from docs.mistral.ai; small-4 lists no cached-input price; batch discounts unverified.
  m("mistral-large-4", 0.7, 2.1, 3, {
    cacheRead: 0.07,
    verification: { batchDiscountVerified: false },
  }),
  m("mistral-small-4", 0.15, 0.6, 2, {
    verification: { cacheReadVerified: false, cacheWriteVerified: false, batchDiscountVerified: false },
  }),
  m("ministral-3-3b", 0.1, 0.1, 1, {
    verification: { cacheReadVerified: false, cacheWriteVerified: false, batchDiscountVerified: false },
  }),
  // DeepSeek: peak rates (conservative), no batch discount assumed.
  m("deepseek-v4-pro", 1.32, 3.96, 3, { cacheRead: 0.044, batchDiscount: 0 }),
  m("deepseek-flash", 0.3, 1.2, 1, { cacheRead: 0.006, batchDiscount: 0 }),
  // Groq: gpt-oss-120b base & cached prices verified from official Groq docs (batch unverified);
  // qwen3.8-27b and gpt-oss-20b remain unverified third-party estimates.
  m("groq/qwen3.8-27b", 0.8, 4, 2, {
    priceSource: "third-party-unverified",
  }),
  m("groq/gpt-oss-120b", 0.33, 0.71, 2, {
    cacheRead: 0.17,
    priceSource: "official",
    verification: { batchDiscountVerified: false },
  }),
  m("groq/gpt-oss-20b", 0.075, 0.3, 1, {
    cacheRead: 0.0375,
    priceSource: "third-party-unverified",
  }),
];
