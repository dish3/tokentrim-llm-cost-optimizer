import { z } from "zod";
import { CATALOG } from "../../../src/catalog";
import { allow, db, isDbConfigured } from "../../../src/db";
import { intakeSchema } from "../../../src/intake";

const short = z.string().max(100).optional();
const lead = z.object({ email: z.string().email().max(200), company: short, role: short, spend_band: short, wants_call: z.literal("on").optional() });
const fail = (status: number, error = "could not save") => Response.json({ error }, { status });

export async function POST(req: Request) {
  if (!isDbConfigured()) {
    return fail(503, "Saving reports is unavailable because database storage is not configured.");
  }
  try {
    const raw = await req.text();
    if (raw.length > 10000) return fail(413, "Request payload is too large.");
    const body = JSON.parse(raw);
    const contact = lead.safeParse(body.contact);
    const report = intakeSchema.safeParse({ lines: body.lines });
    if (!contact.success || !report.success) return fail(400, "Please check your contact email and workload values.");
    if (!report.data.lines.every((l) => CATALOG.some((m) => m.id === l.modelId))) return fail(400, "Unknown model selected.");
    if (!(await allow(req, "report", 3, 80).catch(() => false))) return fail(429, "Rate limit reached. Please try again later.");

    const lines = report.data.lines.map((l) => ({ ...l, inferred: [] }));
    const [{ id }] = await db<{ id: string }[]>("reports", { lines });
    await db("leads", { report_id: id, ...contact.data });

    const baseUrl = (process.env.SITE_URL?.trim() || new URL(req.url).origin).replace(/\/+$/, "");
    const url = `${baseUrl}/r/${id}`;
    let emailed = false;
    if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: contact.data.email,
          subject: "Your LLM cost report", text: `View your report: ${url}` }),
      });
      emailed = res.ok;
    }
    return Response.json({ url, emailed });
  } catch {
    return fail(500);
  }
}
