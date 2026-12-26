import type { Line, Model } from "./types";

export const ASSUMPTIONS = {
  routeShare: 0.3, // share of "good enough" requests assumed easy
  cacheHitRate: 0.9,
  commitDiscount: 0.2,
};

type Mix = { model: Model; share: number }[];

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

function cost(line: Line, mix: Mix, caching: boolean, batch: boolean): number {
  return mix.reduce((sum, { model, share }) => {
    let inputPrice = model.input;
    if (caching && model.cacheRead !== undefined) {
      const hit = ASSUMPTIONS.cacheHitRate;
      const prefixPrice = hit * model.cacheRead + (1 - hit) * (model.cacheWrite ?? model.input);
      const blended = (1 - line.prefixShare) * model.input + line.prefixShare * prefixPrice;
      inputPrice = Math.max(0, Math.min(model.input, blended));
    }
    const sync = (line.requests * (line.inputTokens * inputPrice + line.outputTokens * model.output)) / 1e6;
    const discount = Math.min(1, Math.max(0, model.batchDiscount ?? 0));
    const factor = batch ? 1 - line.batchShare * discount : 1;
    return sum + share * sync * factor;
  }, 0);
}

const solo = (model: Model): Mix => [{ model, share: 1 }];
const list = (line: Line, model: Model) => cost(line, solo(model), false, false);
const optimised = (line: Line, mix: Mix) => cost(line, mix, true, true);

/** Levers apply in order: downgrade, routing, caching, batch. Each is measured on what is left. */
export function analyseLine(line: Line, catalog: Model[]) {
  assertValidLine(line);
  const current = catalog.find((m) => m.id === line.modelId);
  if (!current) throw new Error(`Unknown model: ${line.modelId}`);

  if (line.requests === 0 || line.inputTokens + line.outputTokens === 0) {
    return {
      spend: 0,
      optimisedSpend: 0,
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
  const afterRouting = cost(line, mix, false, false);
  const afterCaching = cost(line, mix, true, false);
  const final = cost(line, mix, true, true);

  return {
    spend,
    optimisedSpend: final,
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
