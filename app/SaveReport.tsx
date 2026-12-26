"use client";
import { useState, type FormEvent } from "react";
import type { Line } from "../src/types";

export function SaveReport({ lines, title, offerCall }: { title: string; offerCall: boolean; lines: (Line & { inferred?: string[] })[] }) {
  const [status, setStatus] = useState("");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const contact = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
    setSaving(true);
    setStatus("Saving…");
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        body: JSON.stringify({ contact, lines: lines.map((l) => ({ ...l, inferred: l.inferred ?? [] })) }),
      }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!res?.ok || !data) {
        return setStatus(typeof data?.error === "string" ? data.error : "Could not save. Please try again later.");
      }
      setUrl(data.url);
      setStatus(data.emailed ? "Saved and emailed." : "Saved. Email was not sent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <h2>{title}</h2>
      <label htmlFor="report-email">Email <input id="report-email" name="email" type="email" autoComplete="email" required /></label>
      <label htmlFor="report-company"> Company (optional) <input id="report-company" name="company" type="text" autoComplete="organization" /></label>
      <label htmlFor="report-role"> Role (optional) <input id="report-role" name="role" type="text" autoComplete="organization-title" /></label>
      <label htmlFor="report-spend-band"> Monthly LLM spend (optional)
        <select id="report-spend-band" name="spend_band" autoComplete="off"><option value="">Choose</option><option>Under $100</option><option>$100 to $1,000</option><option>Over $1,000</option></select>
      </label>
      {offerCall && <label htmlFor="report-wants-call"><input id="report-wants-call" type="checkbox" name="wants_call" style={{ display: "inline", width: "auto", marginRight: 8 }} />I want a call with Meterline about these savings</label>}
      <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save and get link"}</button>
      <p aria-live="polite">{status} {url && <a href={url}>Open public report</a>}</p>
    </form>
  );
}
