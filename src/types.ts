export const TASKS = ["chat", "extraction", "summarisation", "code", "rag", "agentic"] as const;
export const QUALITIES = ["frontier", "good", "cheapest"] as const;
export type Task = (typeof TASKS)[number];
export type Quality = (typeof QUALITIES)[number];
export type Tier = 1 | 2 | 3; // 3 = frontier

export type PriceSource = "official" | "third-party-unverified";

export interface PriceVerification {
  basePricesVerified: boolean;
  cacheReadVerified: boolean;
  cacheWriteVerified: boolean;
  batchDiscountVerified: boolean;
}

/** Prices are USD per 1M tokens. */
export interface Model {
  id: string;
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number; // defaults to the input price
  batchDiscount?: number; // 0.5 means 50% off
  priceSource?: PriceSource;
  verification?: PriceVerification;
  batchDiscountVerified?: boolean;
  tiers: Record<Task, Tier>;
}

export interface Line {
  modelId: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  task: Task;
  quality: Quality;
  prefixShare: number; // 0..1
  batchShare: number; // 0..1
}
