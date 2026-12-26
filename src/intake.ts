import { z } from "zod";
import { QUALITIES, TASKS } from "./types";

const share = z.number().min(0).max(1);
export const intakeSchema = z.object({
  lines: z.array(z.object({
    modelId: z.string().min(1),
    requests: z.number().int().positive(),
    inputTokens: z.number().int().positive(),
    outputTokens: z.number().int().positive(),
    task: z.enum(TASKS),
    quality: z.enum(QUALITIES),
    prefixShare: share,
    batchShare: share,
    inferred: z.array(z.string()),
  }).strict()).min(1).max(10),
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
