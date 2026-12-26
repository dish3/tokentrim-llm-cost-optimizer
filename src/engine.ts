import type { Line, Model } from "./types";

export const ASSUMPTIONS = {
  routeShare: 0.3, // share of "good enough" requests assumed easy
  cacheHitRate: 0.9,
  commitDiscount: 0.2,
};

type Mix = { model: Model; share: number }[];
type CacheMode = "none" | "verified" | "all";
type BatchMode = "none" | "verified" | "all";

export const isBasePriceVerified = (model: Model): boolean =>
  model.verification ? model.verification.basePricesVerified : model.priceSource !== "third-party-unverified";

export const isCacheReadVerified = (model: Model): boolean =>
  model.verification ? model.verification.cacheReadVerified : model.priceSource !== "third-party-unverified";

export const isCacheWriteVerified = (model: Model): boolean =>
  model.verification ? model.verification.cacheWriteVerified : model.priceSource !== "third-party-unverified";

export const isBatchDiscountVerified = (model: Model): boolean =>
  model.verification ? model.verification.batchDiscountVerified : model.batchDiscountVerified !== false;

function assertValidLine(line: Line) {
  if (
    !Number.isFinite(line.requests) ||
    !Number.isFinite(line.inputTokens) ||
    !Number.isFinite(line.outputTokens) ||
    !Number.isFinite(line.prefixShare) ||
    !Number.isFinite(line.batchShare) ||
    line.requests < 0 ||
    line.inputTokens < 0 ||
    line.outputTokens < 0 ||
    line.prefixShare < 0 ||
    line.prefixShare > 1 ||
    line.batchShare < 0 ||
    line.batchShare > 1
  ) {
    throw new Error("Invalid workload line");
  }
}

function cost(line: Line, mix: Mix, cacheMode: CacheMode, batchMode: BatchMode): number {
  return mix.reduce((sum, { model, share }) => {
    let inputPrice = model.input;
    const allowCache =
      model.cacheRead !== undefined &&
      (cacheMode === "all" || (cacheMode === "verified" && isCacheReadVerified(model)));
    if (allowCache && model.cacheRead !== undefined) {
      const hit = ASSUMPTIONS.cacheHitRate;
      const writePrice =
        model.cacheWrite !== undefined &&
        (cacheMode === "all" || isCacheWriteVerified(model) || model.cacheWrite >= model.input)
          ? model.cacheWrite
          : model.input;
      const prefixPrice = hit * model.cacheRead + (1 - hit) * writePrice;
      const blended = (1 - line.prefixShare) * model.input + line.prefixShare * prefixPrice;
      inputPrice = Math.max(0, Math.min(model.input, blended));
    }
    const sync = (line.requests * (line.inputTokens * inputPrice + line.outputTokens * model.output)) / 1e6;
    const discount = Math.min(1, Math.max(0, model.batchDiscount ?? 0));
    const applyBatch =
      batchMode === "all" || (batchMode === "verified" && isBatchDiscountVerified(model));
    const factor = applyBatch ? 1 - line.batchShare * discount : 1;
    return sum + share * sync * factor;
  }, 0);
}

const solo = (model: Model): Mix => [{ model, share: 1 }];
const list = (line: Line, model: Model) => cost(line, solo(model), "none", "none");
const optimised = (line: Line, mix: Mix) => cost(line, mix, "verified", "verified");

/** Levers apply in order: downgrade, routing, caching, batch. Each is measured on what is left.
 * Unverified cache and batch discounts are excluded from primary optimisedSpend/levers and reported separately. */
export function analyseLine(line: Line, catalog: Model[]) {
  assertValidLine(line);
  const current = catalog.find((m) => m.id === line.modelId);
  if (!current) throw new Error(`Unknown model: ${line.modelId}`);

  if (line.requests === 0 || line.inputTokens + line.outputTokens === 0) {
    return {
      spend: 0,
      optimisedSpend: 0,
      estimatedOptimisedSpend: 0,
      unverifiedCacheExtra: 0,
      unverifiedBatchExtra: 0,
      hasUnverifiedPricing: !isBasePriceVerified(current),
      model: current,
      routedTo: undefined,
      topOptions: [current],
      levers: { downgrade: 0, routing: 0, caching: 0, batch: 0 },
      commitmentExtra: 0,
    };
  }

  const spend = list(line, current);
  const minTier = { frontier: 3, good: 2, cheapest: 1 }[line.quality];

  const options = [current, ...catalog.filter(
    (m) => m.id !== current.id && m.tiers[line.task] >= minTier && list(line, m) < spend,
  )].sort((a, b) => optimised(line, solo(a)) - optimised(line, solo(b)));
  const chosen = options[0];

  let mix = solo(chosen);
  let small: Model | undefined;
  if (line.quality === "good") {
    small = catalog
      .filter((m) => m.tiers[line.task] >= minTier && list(line, m) < list(line, chosen))
      .sort((a, b) => optimised(line, solo(a)) - optimised(line, solo(b)))[0];
    if (small) {
      const routed: Mix = [
        { model: chosen, share: 1 - ASSUMPTIONS.routeShare },
        { model: small, share: ASSUMPTIONS.routeShare },
      ];
      if (optimised(line, routed) < optimised(line, mix)) mix = routed;
      else small = undefined;
    }
  }

  const afterDowngrade = list(line, chosen);
  const afterRouting = cost(line, mix, "none", "none");
  const afterCaching = cost(line, mix, "verified", "none");
  const final = cost(line, mix, "verified", "verified");

  const withUnverifiedCache = cost(line, mix, "all", "verified");
  const estimatedFinal = cost(line, mix, "all", "all");
  const unverifiedCacheExtra = Math.max(0, final - withUnverifiedCache);
  const unverifiedBatchExtra = Math.max(0, withUnverifiedCache - estimatedFinal);
  const hasUnverifiedPricing =
    !isBasePriceVerified(current) ||
    !isBasePriceVerified(chosen) ||
    (small !== undefined && !isBasePriceVerified(small));

  return {
    spend,
    optimisedSpend: final,
    estimatedOptimisedSpend: estimatedFinal,
    unverifiedCacheExtra,
    unverifiedBatchExtra,
    hasUnverifiedPricing,
    model: chosen,
    routedTo: small,
    topOptions: options.slice(0, 3),
    levers: {
      downgrade: spend - afterDowngrade,
      routing: afterDowngrade - afterRouting,
      caching: afterRouting - afterCaching,
      batch: afterCaching - final,
    },
    commitmentExtra: final * ASSUMPTIONS.commitDiscount, // reported separately
  };
}
