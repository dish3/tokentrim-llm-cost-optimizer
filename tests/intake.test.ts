import { expect, it } from "vitest";
import { parseIntake } from "../src/intake";

const good = {
  modelId: "a", requests: 1, inputTokens: 1, outputTokens: 1, task: "chat",
  quality: "good", prefixShare: 0, batchShare: 0, inferred: [],
};
it("accepts valid output", () => {
  expect(parseIntake(JSON.stringify({ lines: [good] }))).not.toBeNull();
});
it("rejects non-JSON", () => {
  expect(parseIntake("Sure! Here you go")).toBeNull();
});
it("rejects out-of-range values", () => {
  expect(parseIntake(JSON.stringify({ lines: [{ ...good, batchShare: 40 }] }))).toBeNull();
});
it("accepts zero outputTokens when inputTokens is positive", () => {
  expect(parseIntake(JSON.stringify({ lines: [{ ...good, inputTokens: 100, outputTokens: 0 }] }))).not.toBeNull();
});
it("rejects workloads with zero total tokens or non-positive requests", () => {
  expect(parseIntake(JSON.stringify({ lines: [{ ...good, inputTokens: 0, outputTokens: 0 }] }))).toBeNull();
  expect(parseIntake(JSON.stringify({ lines: [{ ...good, requests: 0 }] }))).toBeNull();
  expect(parseIntake(JSON.stringify({ lines: [{ ...good, inputTokens: -1 }] }))).toBeNull();
});
