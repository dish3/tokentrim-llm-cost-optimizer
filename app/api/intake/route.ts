import { CATALOG } from "../../../src/catalog";
import { allow, isDbConfigured } from "../../../src/db";
import { parseIntake } from "../../../src/intake";
import { QUALITIES, TASKS } from "../../../src/types";

const fail = (status: number, error = "intake unavailable") => Response.json({ error }, { status });

export async function POST(req: Request) {
  const { GEMINI_API_KEY: key, GEMINI_MODEL: model } = process.env;
  if (!key || !model) {
    return fail(503, "AI intake is not configured on the server. Please fill in the form below.");
  }
  if (!isDbConfigured()) {
    return fail(503, "AI intake rate limiting is not configured on the server. Please fill in the form below.");
  }

  // Durable daily limits. If the database is down, fail closed.
  if (!(await allow(req, "intake", 5, 100).catch(() => false))) {
    return fail(429, "AI intake limit reached or temporarily unavailable. Please fill in the form below.");
  }

  try {
    const { text } = await req.json();
    if (typeof text !== "string" || text.length > 1000) return fail(400, "Please provide a description under 1,000 characters.");
    const system = `Turn the description into JSON {"lines":[{modelId,requests,inputTokens,outputTokens,task,quality,prefixShare,batchShare,inferred}]}.
modelId: one of ${CATALOG.map((m) => m.id)}. task: one of ${TASKS}. quality: one of ${QUALITIES}.
requests are per month. Shares are 0 to 1. Estimate missing values and list their field names in inferred.`;
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2000 },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return fail(502);
    const data = parseIntake((await res.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? "");
    const known = data?.lines.every((l) => CATALOG.some((m) => m.id === l.modelId));
    return data && known ? Response.json(data) : fail(502);
  } catch {
    return fail(502);
  }
}
