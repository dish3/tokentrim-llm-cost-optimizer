import { z } from "zod";
import { QUALITIES, TASKS } from "./types";

const share = z.number().min(0).max(1);
export const intakeSchema = z.object({
  lines: z.array(z.object({
    modelId: z.string().min(1),
    requests: z.number().positive(),
    inputTokens: z.number().nonnegative(),
    outputTokens: z.number().nonnegative(),
    task: z.enum(TASKS),
    quality: z.enum(QUALITIES),
    prefixShare: share,
    batchShare: share,
    inferred: z.array(z.string()),
  }).strict().refine((l) => l.inputTokens + l.outputTokens > 0, {
    message: "At least one of inputTokens or outputTokens must be greater than 0",
  })).min(1).max(10),
});

/** Returns null on any bad output, so the UI can fall back to the manual form. */
export function parseIntake(raw: string) {
  try {
    const result = intakeSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
