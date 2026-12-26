import { CATALOG } from "./catalog";
import { analyseLine } from "./engine";
import { db } from "./db";
import type { Line } from "./types";

export async function loadReport(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db<{ lines: Line[] }[]>(`reports?id=eq.${id}&select=lines`);
  if (!row) return null;
  const items = row.lines.map((line) => ({ line, result: analyseLine(line, CATALOG) }));
  const saving = items.reduce((s, i) => s + i.result.spend - i.result.optimisedSpend, 0);
  return { items, saving };
}
