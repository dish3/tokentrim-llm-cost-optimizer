import { CATALOG } from "./catalog";
import { db } from "./db";

export const DAILY_GEMINI_BUDGET_USD = 5;
export const DAILY_GEMINI_BUDGET_MICROUSD = DAILY_GEMINI_BUDGET_USD * 1_000_000;
export const GEMINI_BUDGET_KEY = "gemini_intake_spend";

export interface GeminiModelPricing {
  modelId: string;
  inputPer1M: number;
  outputPer1M: number;
}

const MODEL_ID_PATTERN = /^[a-zA-Z0-9._-]+$/;

/** Resolves documented Gemini pricing from CATALOG; returns null for unknown or unpriced models. */
export function resolveGeminiModel(rawModel: string | undefined): GeminiModelPricing | null {
  if (!rawModel) return null;
  const trimmed = rawModel.trim().replace(/^models\//, "");
  if (!trimmed || !MODEL_ID_PATTERN.test(trimmed)) return null;
  const entry = CATALOG.find(
    (m) => m.id === trimmed && m.id.startsWith("gemini-") && m.priceSource === "official",
  );
  if (!entry) return null;
  return {
    modelId: entry.id,
    inputPer1M: entry.input,
    outputPer1M: entry.output,
  };
}

/**
 * Conservative worst-case cost estimate in micro-USD (1 USD = 1,000,000 micro-USD).
 * Assumes up to 1 token per character plus 256 framing tokens for input, and full maxOutputTokens for output.
 */
export function estimateWorstCaseCostMicroUsd(
  userTextLength: number,
  systemTextLength: number,
  maxOutputTokens: number,
  pricing: GeminiModelPricing,
): number {
  const maxInputTokens = Math.max(1, userTextLength + systemTextLength + 256);
  const maxOut = Math.max(0, maxOutputTokens);
  return Math.ceil(maxInputTokens * pricing.inputPer1M + maxOut * pricing.outputPer1M);
}

const isFiniteNonNegative = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * Computes actual Gemini call cost in micro-USD from response usageMetadata.
 * Includes thinking tokens (thoughtsTokenCount) at the output rate. Returns null if usage is missing/invalid.
 */
export function calculateActualCostMicroUsd(
  usageMetadata: unknown,
  pricing: GeminiModelPricing,
): number | null {
  if (typeof usageMetadata !== "object" || usageMetadata === null || Array.isArray(usageMetadata)) {
    return null;
  }
  const usage = usageMetadata as Record<string, unknown>;
  if (!isFiniteNonNegative(usage.promptTokenCount) || !isFiniteNonNegative(usage.candidatesTokenCount)) {
    return null;
  }
  const thoughts = usage.thoughtsTokenCount === undefined ? 0 : usage.thoughtsTokenCount;
  if (!isFiniteNonNegative(thoughts)) return null;

  let outputTokens = usage.candidatesTokenCount + thoughts;
  if (usage.totalTokenCount !== undefined) {
    if (!isFiniteNonNegative(usage.totalTokenCount)) return null;
    outputTokens = Math.max(outputTokens, usage.totalTokenCount - usage.promptTokenCount);
  }

  return Math.ceil(usage.promptTokenCount * pricing.inputPer1M + outputTokens * pricing.outputPer1M);
}

/** Atomically reserves daily budget before calling Gemini. Fails closed on DB errors or invalid amounts. */
export async function reserveGeminiBudget(
  amountMicroUsd: number,
  capMicroUsd: number = DAILY_GEMINI_BUDGET_MICROUSD,
): Promise<boolean> {
  if (!Number.isFinite(amountMicroUsd) || amountMicroUsd <= 0 || amountMicroUsd > capMicroUsd) {
    return false;
  }
  try {
    const result = await db<unknown>("rpc/reserve_budget", {
      k: GEMINI_BUDGET_KEY,
      amount: Math.ceil(amountMicroUsd),
      cap: capMicroUsd,
    });
    return result === true;
  } catch {
    // Fail closed if budget persistence is unavailable.
    return false;
  }
}

/**
 * Reconciles reserved budget with actual token cost after a Gemini response.
 * When actualMicroUsd is null (failed call or missing usageMetadata), the conservative reservation is kept.
 */
export async function reconcileGeminiBudget(
  reservedMicroUsd: number,
  actualMicroUsd: number | null,
): Promise<void> {
  if (actualMicroUsd === null) return;
  const delta = Math.trunc(actualMicroUsd - reservedMicroUsd);
  if (delta === 0) return;
  try {
    await db<unknown>("rpc/reconcile_budget", {
      k: GEMINI_BUDGET_KEY,
      delta,
    });
  } catch {
    // Keeping the conservative reservation if reconciliation fails never breaches the daily cap.
  }
}
