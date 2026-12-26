"use client";
import { useState, type FormEvent } from "react";
import type { Line } from "../src/types";

export function SaveReport({ lines, title, offerCall }: { title: string; offerCall: boolean; lines: (Line & { inferred?: string[] })[] }) {
  const [status, setStatus] = useState("");
  const [url, setUrl] = useState("");

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const contact = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v));
    setStatus("Saving…");
    const res = await fetch("/api/report", { method: "POST",
      body: JSON.stringify({ contact, lines: lines.map((l) => ({ ...l, inferred: l.inferred ?? [] })) }) }).catch(() => null);
    if (!res?.ok) return setStatus("Could not save. Please try again later.");
    const data = await res.json();
    setUrl(data.url);
    setStatus(data.emailed ? "Saved and emailed." : "Saved. Email was not sent.");
  }

  return (
    <form onSubmit={save}>
      <h2>{title}</h2>
      <label>Email <input name="email" type="email" required /></label>
      <label> Company (optional) <input name="company" /></label>
      <label> Role (optional) <input name="role" /></label>
      <label> Monthly LLM spend (optional)
        <select name="spend_band"><option value="">Choose</option><option>Under $100</option><option>$100 to $1,000</option><option>Over $1,000</option></select>
      </label>
      {offerCall && <label><input type="checkbox" name="wants_call" style={{ display: "inline", width: "auto", marginRight: 8 }} />I want a call with Meterline about these savings</label>}
      <button>Save and get link</button>
      <p aria-live="polite">{status} {url && <a href={url}>Open public report</a>}</p>
    </form>
  );
}
