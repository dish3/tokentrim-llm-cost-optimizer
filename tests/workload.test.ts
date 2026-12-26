import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";
import type { Line } from "../src/types";
import {
  STORAGE_KEY,
  STORAGE_VERSION,
  areWorkloadsValid,
  createBlankLine,
  loadSavedLines,
  parseNumericInput,
  sanitizeSavedLines,
  saveLines,
  type StorageLike,
} from "../src/workload";

const validLine: Line = {
  modelId: CATALOG[0].id,
  requests: 1000,
  inputTokens: 500,
  outputTokens: 100,
  task: "chat",
  quality: "good",
  prefixShare: 0.2,
  batchShare: 0.1,
};

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

describe("workload validation", () => {
  it("starts with an empty initial workload that does not validate for pricing", () => {
    const blank = createBlankLine();
    expect(blank).toEqual({
      modelId: CATALOG[0].id,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      task: "chat",
      quality: "good",
      prefixShare: 0,
      batchShare: 0,
    });
    expect(areWorkloadsValid([blank])).toBe(false);
    expect(areWorkloadsValid([])).toBe(false);
  });

  it("rejects zero requests", () => {
    expect(areWorkloadsValid([{ ...validLine, requests: 0 }])).toBe(false);
  });

  it("rejects negative token values, zero total tokens, and non-finite numbers", () => {
    expect(areWorkloadsValid([{ ...validLine, inputTokens: -1 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, outputTokens: -1 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, inputTokens: 0, outputTokens: 0 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, requests: Number.NaN }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, inputTokens: Number.POSITIVE_INFINITY }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, outputTokens: 0 }])).toBe(true);
    expect(areWorkloadsValid([{ ...validLine, inputTokens: 0 }])).toBe(true);
  });

  it("rejects invalid shares and accepts 0..1 boundaries", () => {
    expect(areWorkloadsValid([{ ...validLine, prefixShare: -0.01 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, prefixShare: 1.01 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, batchShare: -0.5 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, batchShare: 2 }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, prefixShare: Number.NaN }])).toBe(false);
    expect(areWorkloadsValid([{ ...validLine, prefixShare: 0, batchShare: 1 }])).toBe(true);
  });

  it("hides results when an empty second workload is added", () => {
    expect(areWorkloadsValid([validLine])).toBe(true);
    expect(areWorkloadsValid([validLine, createBlankLine()])).toBe(false);
  });

  it("parses empty numeric inputs safely without NaN", () => {
    expect(parseNumericInput("")).toBe(0);
    expect(parseNumericInput("not-a-number")).toBe(0);
    expect(parseNumericInput("42")).toBe(42);
    expect(parseNumericInput("0.25")).toBe(0.25);
  });
});

describe("localStorage persistence and hydration", () => {
  it("returns null for new users with empty storage", () => {
    const storage = memoryStorage();
    expect(loadSavedLines(storage, CATALOG)).toBeNull();
  });

  it("persists and restores user-entered values", () => {
    const storage = memoryStorage();
    saveLines(storage, [validLine]);
    expect(loadSavedLines(storage, CATALOG)).toEqual([validLine]);
  });

  it("safely ignores stale unversioned, invalid, or outdated saved data", () => {
    expect(loadSavedLines(memoryStorage({ [STORAGE_KEY]: "not-json" }), CATALOG)).toBeNull();
    expect(loadSavedLines(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ bad: true }) }), CATALOG)).toBeNull();
    // Stale unversioned array written by the old default workload must be ignored.
    expect(
      loadSavedLines(
        memoryStorage({
          [STORAGE_KEY]: JSON.stringify([
            {
              modelId: "groq/qwen3.8-27b",
              requests: 40000,
              inputTokens: 1500,
              outputTokens: 300,
              task: "chat",
              quality: "good",
              prefixShare: 0.5,
              batchShare: 0,
            },
          ]),
        }),
        CATALOG,
      ),
    ).toBeNull();
    expect(
      loadSavedLines(
        memoryStorage({
          [STORAGE_KEY]: JSON.stringify({
            version: STORAGE_VERSION,
            lines: [
              null,
              { ...validLine, modelId: "removed-model" },
              { ...validLine, requests: null },
              { ...validLine, prefixShare: 5 },
              { ...validLine, task: "unknown-task" },
            ],
          }),
        }),
        CATALOG,
      ),
    ).toBeNull();
  });

  it("filters out invalid rows while preserving valid rows", () => {
    const sanitized = sanitizeSavedLines(
      [
        { ...validLine, modelId: "removed-model" },
        { ...validLine, inferred: ["requests", 123] },
      ],
      CATALOG,
    );
    expect(sanitized).toEqual([{ ...validLine, inferred: ["requests"] }]);
  });

  it("does not throw when storage fails and does not overwrite before hydration completes", () => {
    const failing: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadSavedLines(failing, CATALOG)).toBeNull();
    expect(() => saveLines(failing, [validLine])).not.toThrow();

    const preExisting = JSON.stringify({ version: STORAGE_VERSION, lines: [validLine] });
    const storage = memoryStorage({ [STORAGE_KEY]: preExisting });
    let loaded = false;
    const maybePersist = (linesToSave: Line[]) => {
      if (loaded) saveLines(storage, linesToSave);
    };

    // Before hydration finishes, initial blank state must not overwrite saved data.
    maybePersist([createBlankLine()]);
    expect(storage.getItem(STORAGE_KEY)).toBe(preExisting);

    const hydrated = loadSavedLines(storage, CATALOG);
    loaded = true;
    expect(hydrated).toEqual([validLine]);
    maybePersist(hydrated ?? [createBlankLine()]);
    expect(storage.getItem(STORAGE_KEY)).toBe(preExisting);
  });

  it("removes a workload's contribution when cleared or deleted", () => {
    const second: Line = { ...validLine, requests: 5000 };
    const two = [validLine, second];
    expect(areWorkloadsValid(two)).toBe(true);

    // Clearing requests on the second workload invalidates calculations until completed or removed.
    const cleared = [validLine, { ...second, requests: parseNumericInput("") }];
    expect(areWorkloadsValid(cleared)).toBe(false);

    // Deleting the second workload leaves only the first workload.
    const deleted = two.filter((_, idx) => idx !== 1);
    expect(deleted).toEqual([validLine]);
    expect(areWorkloadsValid(deleted)).toBe(true);
  });
});
