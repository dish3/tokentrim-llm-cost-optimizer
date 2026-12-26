import { TASKS, type Model, type PriceSource, type Task, type Tier } from "./types";

// USD per 1M tokens, standard tier, short context. Sources: PRICING_SOURCES.md
export const SAMPLE_PRICES: boolean = false;
const m = (
  id: string,
  input: number,
  output: number,
  tier: Tier,
  cacheRead?: number,
  cacheWrite?: number,
  batchDiscount = 0.5,
  priceSource: PriceSource = "official",
  batchDiscountVerified = true,
): Model => ({
  id, input, output, cacheRead, cacheWrite, batchDiscount, priceSource, batchDiscountVerified,
  tiers: Object.fromEntries(TASKS.map((t) => [t, tier])) as Record<Task, Tier>,
});

export const CATALOG: Model[] = [
  m("gpt-6.3-astra", 8, 40, 3, 0.4, 10),
  m("gpt-6.2-sol", 2, 10, 2, 0.1, 2.5),
  m("gpt-6-luna", 0.1, 0.5, 1, 0.01, 0.125),
  m("claude-opus-5-6", 4, 20, 3, 0.2, 5),
  m("claude-sonnet-5-6", 2, 10, 2, 0.1, 2.5),
  m("claude-haiku-5-5", 0.1, 0.5, 1, 0.01, 0.125), // prompts up to 100k tokens
  m("gemini-4-carbon", 4, 20, 3, 0.2),
  m("gemini-4-hydrogen", 1.5, 7.5, 2, 0.075),
  m("gemini-3.1-flash-lite", 0.25, 1.5, 1, 0.025),
  // Mistral: base list prices from docs.mistral.ai; 50% batch discount and small-4 cache read are unverified.
  m("mistral-large-4", 0.7, 2.1, 3, 0.07, undefined, 0.5, "official", false),
  m("mistral-small-4", 0.15, 0.6, 2, 0.015, undefined, 0.5, "official", false),
  m("ministral-3-3b", 0.1, 0.1, 1, undefined, undefined, 0.5, "official", false),
  // DeepSeek: peak rates (conservative), no batch discount assumed.
  m("deepseek-v4-pro", 1.32, 3.96, 3, 0.044, undefined, 0),
  m("deepseek-flash", 0.3, 1.2, 1, 0.006, undefined, 0),
  // Open-weight on Groq: unverified third-party estimates, verify before relying on them.
  m("groq/qwen3.8-27b", 0.8, 4, 2, undefined, undefined, 0.5, "third-party-unverified", false),
  m("groq/gpt-oss-120b", 0.15, 0.6, 2, 0.075, undefined, 0.5, "third-party-unverified", false),
  m("groq/gpt-oss-20b", 0.075, 0.3, 1, 0.0375, undefined, 0.5, "third-party-unverified", false),
];
