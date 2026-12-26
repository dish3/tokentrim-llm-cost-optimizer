import { CATALOG } from "./catalog";
import { analyseLine } from "./engine";
import { db, isDbConfigured } from "./db";
import { sanitizeSavedLines } from "./workload";
import type { Line } from "./types";

export async function loadReport(id: string) {
  if (!isDbConfigured()) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db<{ lines: Line[] }[]>(`reports?id=eq.${id}&select=lines`);
  if (!row) return null;
  const validLines = sanitizeSavedLines(row.lines, CATALOG);
  if (!validLines) return null;
  const items = validLines.map((line) => ({ line, result: analyseLine(line, CATALOG) }));
  const saving = items.reduce((s, i) => s + i.result.spend - i.result.optimisedSpend, 0);
  const unverifiedCacheExtra = items.reduce((s, i) => s + i.result.unverifiedCacheExtra, 0);
  const unverifiedBatchExtra = items.reduce((s, i) => s + i.result.unverifiedBatchExtra, 0);
  const hasUnverifiedPricing = items.some((i) => i.result.hasUnverifiedPricing);
  return { items, saving, unverifiedCacheExtra, unverifiedBatchExtra, hasUnverifiedPricing };
}
