"use client";
import { useEffect, useState } from "react";
import { CATALOG } from "../src/catalog";
import { analyseLine } from "../src/engine";
import { SaveReport } from "./SaveReport";
import { QUALITIES, TASKS, type Line } from "../src/types";

const blank: Line = { modelId: CATALOG[0].id, requests: 40000, inputTokens: 1500, outputTokens: 300,
  task: "chat", quality: "good", prefixShare: 0.5, batchShare: 0 };
const numbers = [["requests", "Requests per month"], ["inputTokens", "Input tokens per request"],
  ["outputTokens", "Output tokens per request"], ["prefixShare", "Repeated prefix (0 to 1)"],
  ["batchShare", "Can wait 24h (0 to 1)"]] as const;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tierName = { 1: "Basic", 2: "Good", 3: "Frontier" };
export default function Page() {
  const [lines, setLines] = useState<(Line & { inferred?: string[] })[]>([blank]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [months, setMonths] = useState(1);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("lines") ?? "null");
      if (Array.isArray(saved) && saved.length) setLines(saved.filter((l) => CATALOG.some((c) => c.id === l.modelId)).concat([]));
    } catch {
      // ignore unreadable saved data
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem("lines", JSON.stringify(lines));
  }, [lines, loaded]);

  const update = (i: number, patch: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function fill() {
    setMessage("Reading your description…");
    try {
      const res = await fetch("/api/intake", { method: "POST", body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error();
      setLines((await res.json()).lines);
      setMessage("Please check the values, especially the inferred ones.");
    } catch {
      setMessage("AI intake is unavailable. Please fill in the form below.");
    }
  }

  const valid = lines.every((l) => l.requests >= 0 && l.inputTokens >= 0 && l.outputTokens >= 0 &&
    [l.prefixShare, l.batchShare].every((s) => s >= 0 && s <= 1));
  const results = valid ? lines.map((l) => analyseLine(l, CATALOG)) : [];
  const saving = results.reduce((s, r) => s + r.spend - r.optimisedSpend, 0);
  const levers = (["downgrade", "routing", "caching", "batch"] as const).map(
    (k) => [k, results.reduce((s, r) => s + r.levers[k], 0)] as const);

  const spend = results.reduce((t, r) => t + r.spend, 0);

  return (
    <main>
      <div className="brand">TokenTrim</div>
      <h1>Your LLM bill has room to shrink</h1>
      <p className="lead">Describe your workload and see cheaper models, caching and batch savings. Free, no login, prices from provider pages.</p>
      <div className="cols">
        <div>
          <div className="panel">
            <label>Describe your workload in your own words
              <textarea rows={3} maxLength={1000} value={text} placeholder="A support bot with 40,000 chats a month and a long system prompt" onChange={(e) => setText(e.target.value)} />
            </label>
            <button onClick={fill} disabled={!text.trim()}>Fill the form</button>
            <p aria-live="polite">{message}</p>
          </div>
          {lines.map((l, i) => (
            <fieldset key={i}>
              <legend>Workload {i + 1}</legend>
              {l.inferred?.length ? <p>Guessed by AI, please check: {l.inferred.join(", ")}</p> : null}
              <label>Current model
                <select value={l.modelId} onChange={(e) => update(i, { modelId: e.target.value })}>
                  {CATALOG.map((c) => <option key={c.id}>{c.id}</option>)}
                </select>
              </label>
              <div className="pair">
                <label>Task
                  <select value={l.task} onChange={(e) => update(i, { task: e.target.value as Line["task"] })}>
                    {TASKS.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label>Quality
                  <select value={l.quality} onChange={(e) => update(i, { quality: e.target.value as Line["quality"] })}>
                    {QUALITIES.map((q) => <option key={q}>{q}</option>)}
                  </select>
                </label>
                {numbers.map(([key, name]) => (
                  <label key={key}>{name}
                    <input type="number" min={0} step="any" value={l[key]} onChange={(e) => update(i, { [key]: Number(e.target.value) })} />
                  </label>
                ))}
              </div>
              {lines.length > 1 && <button className="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
            </fieldset>
          ))}
          <button className="ghost" onClick={() => setLines([...lines, blank])}>Add workload</button>
        </div>

        {!valid ? <p role="alert" className="panel">Check your numbers. Shares must be between 0 and 1.</p> : (
          <section aria-label="Results">
            <div className="panel total">
              <h2>You could save each year</h2>
              <div className="big">{usd(saving * 12)}</div>
              <div className="row"><span>Spend now, per month</span><s>{usd(spend)}</s></div>
              <div className="row"><span>Optimised, per month</span><strong>{usd(spend - saving)}</strong></div>
              {saving < 50 && <p>Your setup is already fairly efficient. Savings are under $50 a month.</p>}
              {saving > 1000 && <p><strong>Meterline could cut this further:</strong> an assumed 20% committed discount would save about {usd((spend - saving) * 0.2)} more a month.</p>}
            </div>
            <div className="panel">
              <h2>Where the saving comes from</h2>
              <button className="ghost" onClick={() => setMonths(months === 1 ? 12 : 1)}>{months === 1 ? "Show yearly" : "Show monthly"}</button>
              {levers.map(([name, value]) => (
                <div key={name}>
                  <div className="row"><span>{name}</span><span>{usd(value * months)}</span></div>
                  <div className="bar" style={{ width: `${saving > 0 ? Math.max(0, value / saving) * 100 : 0}%` }} />
                </div>
              ))}
            </div>
            {results.map((r, i) => (
              <div className="panel" key={i}>
                <h3>Workload {i + 1}: {lines[i].modelId} to {r.model.id}</h3>
                <p>{usd(r.spend)} now, {usd(r.optimisedSpend)} optimised. {r.model.id === lines[i].modelId ? "Keep your model and use the pricing levers above." : `${r.model.id} is the cheapest option found at your quality level.`}{r.routedTo ? ` Send easy requests to ${r.routedTo.id}.` : ""}</p>
                <div className="scroll">
                  <table>
                    <thead><tr><th>Model</th><th>Quality</th><th>In / out per 1M</th><th>Trade-off</th></tr></thead>
                    <tbody>
                      {r.topOptions.map((o) => (
                        <tr key={o.id}>
                          <td>{o.id}</td><td>{tierName[o.tiers[lines[i].task]]}</td><td>${o.input} / ${o.output}</td>
                          <td>{o.id === lines[i].modelId ? "No migration work" : "Test on your prompts first"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            <div className="panel">
              <SaveReport lines={lines} offerCall={saving > 1000} title={saving < 50 ? "Tell me when prices drop for my stack" : "Save this report"} />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
