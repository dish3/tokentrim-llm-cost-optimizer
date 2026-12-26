# Prompts
User text is sent separately from the system instruction, with JSON output requested and then validated by `src/intake.ts`.

## System prompt (from app/api/intake/route.ts)
```
Turn the description into JSON {"lines":[{modelId,requests,inputTokens,outputTokens,task,quality,prefixShare,batchShare,inferred}]}.
modelId: one of ${CATALOG.map((m) => m.id)}. task: one of ${TASKS}. quality: one of ${QUALITIES}.
requests are per month. Shares are 0 to 1. Estimate missing values and list their field names in inferred.
```

## Output schema
```ts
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
```

## Why
The model only extracts values. It lists guessed fields so the user can check them.

## What did not work
TODO: record real failed inputs from your own testing and how you fixed them.
