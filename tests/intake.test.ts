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
