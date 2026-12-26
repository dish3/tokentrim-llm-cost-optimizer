import { CATALOG } from "./catalog";
import { QUALITIES, TASKS, type Line, type Model, type Quality, type Task } from "./types";

export const STORAGE_KEY = "lines";
export const STORAGE_VERSION = 2;

export type SavedLine = Line & { inferred?: string[] };

export function createBlankLine(modelId: string = CATALOG[0].id): Line {
  return {
    modelId,
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    task: "chat",
    quality: "good",
    prefixShare: 0,
    batchShare: 0,
  };
}

/** Validates that a list of workloads is non-empty and complete enough to price. */
export function areWorkloadsValid(lines: Line[]): boolean {
  return (
    lines.length > 0 &&
    lines.every(
      (l) =>
        Number.isFinite(l.requests) &&
        Number.isFinite(l.inputTokens) &&
        Number.isFinite(l.outputTokens) &&
        l.requests > 0 &&
        l.inputTokens >= 0 &&
        l.outputTokens >= 0 &&
        l.inputTokens + l.outputTokens > 0 &&
        [l.prefixShare, l.batchShare].every((s) => Number.isFinite(s) && s >= 0 && s <= 1),
    )
  );
}

/** Safely parses a controlled numeric input string without producing NaN. */
export function parseNumericInput(raw: string): number {
  if (raw === "") return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const isValidShare = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

/** Filters and validates persisted workload lines from localStorage, returning null if none are usable. */
export function sanitizeSavedLines(raw: unknown, catalog: Model[] = CATALOG): SavedLine[] | null {
  if (!Array.isArray(raw)) return null;
  const validIds = new Set(catalog.map((m) => m.id));
  const cleaned: SavedLine[] = [];

  for (const item of raw) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.modelId !== "string" || !validIds.has(record.modelId)) continue;
    if (typeof record.task !== "string" || !TASKS.includes(record.task as Task)) continue;
    if (typeof record.quality !== "string" || !QUALITIES.includes(record.quality as Quality)) continue;
    if (
      !isFiniteNonNegative(record.requests) ||
      !isFiniteNonNegative(record.inputTokens) ||
      !isFiniteNonNegative(record.outputTokens) ||
      !isValidShare(record.prefixShare) ||
      !isValidShare(record.batchShare)
    ) {
      continue;
    }

    const line: SavedLine = {
      modelId: record.modelId,
      requests: record.requests,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      task: record.task as Task,
      quality: record.quality as Quality,
      prefixShare: record.prefixShare,
      batchShare: record.batchShare,
    };

    if (Array.isArray(record.inferred)) {
      const inferred = record.inferred.filter((entry): entry is string => typeof entry === "string");
      if (inferred.length > 0) line.inferred = inferred;
    }

    cleaned.push(line);
  }

  return cleaned.length > 0 ? cleaned : null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Loads versioned persisted workloads safely, ignoring stale unversioned or malformed data. */
export function loadSavedLines(storage: StorageLike | undefined, catalog: Model[] = CATALOG): SavedLine[] | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed) ||
      (parsed as { version?: unknown }).version !== STORAGE_VERSION
    ) {
      return null;
    }
    return sanitizeSavedLines((parsed as { lines?: unknown }).lines, catalog);
  } catch {
    // ignore unreadable saved data
    return null;
  }
}

/** Persists versioned workloads safely without throwing on quota or restricted-storage errors. */
export function saveLines(storage: StorageLike | undefined, lines: SavedLine[]): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, lines }));
  } catch {
    // ignore storage write failures
  }
}
