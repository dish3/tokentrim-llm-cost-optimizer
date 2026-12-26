"use client";
import { useEffect, useState } from "react";
import { CATALOG } from "../src/catalog";
import {
  analyseLine,
  isBasePriceVerified,
  isBatchDiscountVerified,
  isCacheReadVerified,
} from "../src/engine";
import { areWorkloadsValid, loadSavedLines, parseNumericInput, saveLines, type SavedLine } from "../src/workload";
import { SaveReport } from "./SaveReport";
import { QUALITIES, TASKS, type Line } from "../src/types";

const blank: Line = {
  modelId: CATALOG[0].id,
  requests: 0,
  inputTokens: 0,
  outputTokens: 0,
  task: "chat",
  quality: "good",
  prefixShare: 0,
  batchShare: 0,
};
const numbers = [["requests", "Requests per month"], ["inputTokens", "Input tokens per request"],
  ["outputTokens", "Output tokens per request"], ["prefixShare", "Repeated prefix (0 to 1)"],
  ["batchShare", "Can wait 24h (0 to 1)"]] as const;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tierName = { 1: "Basic", 2: "Good", 3: "Frontier" };
export default function Page() {
  const [lines, setLines] = useState<SavedLine[]>([blank]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [months, setMonths] = useState(1);

  useEffect(() => {
    const saved = loadSavedLines(typeof localStorage !== "undefined" ? localStorage : undefined, CATALOG);
    if (saved) setLines(saved);
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) saveLines(typeof localStorage !== "undefined" ? localStorage : undefined, lines);
  }, [lines, loaded]);

  const update = (i: number, patch: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function fill() {
    setMessage("Reading your description…");
    try {
      const res = await fetch("/api/intake", { method: "POST", body: JSON.stringify({ text }) });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(payload?.lines) || payload.lines.length === 0) {
        setMessage(typeof payload?.error === "string" ? payload.error : "AI intake is unavailable. Please fill in the form below.");
        return;
      }
      setLines(payload.lines);
      setMessage("Please check the values, especially the inferred ones.");
    } catch {
      setMessage("AI intake is unavailable. Please fill in the form below.");
    }
  }

  const valid =
    areWorkloadsValid(lines) &&
    lines.every((l) => CATALOG.some((c) => c.id === l.modelId));
  const results = valid ? lines.map((l) => analyseLine(l, CATALOG)) : [];
  const saving = results.reduce((s, r) => s + r.spend - r.optimisedSpend, 0);
  const unverifiedCacheExtra = results.reduce((s, r) => s + r.unverifiedCacheExtra, 0);
  const unverifiedBatchExtra = results.reduce((s, r) => s + r.unverifiedBatchExtra, 0);
  const hasUnverifiedPricing = results.some((r) => r.hasUnverifiedPricing);
  const commitmentExtra = results.reduce((s, r) => s + r.commitmentExtra, 0);
  const levers = (["downgrade", "routing", "caching", "batch"] as const).map(
    (k) => [k, results.reduce((s, r) => s + r.levers[k], 0)] as const);

  const spend = results.reduce((t, r) => t + r.spend, 0);
  const estimatedTotalSpend = results.reduce((t, r) => t + r.estimatedOptimisedSpend, 0);

  return (
    <main>
      <div className="brand">TokenTrim</div>
      <h1>Your LLM bill has room to shrink</h1>
      <p className="lead">Describe your workload and see cheaper models, caching and batch savings. Free, no login, list prices from provider docs (third-party estimates marked unverified).</p>
      <div className="cols">
        <div>
          <div className="panel">
            <label htmlFor="workload-description">Describe your workload in your own words
              <textarea
                id="workload-description"
                name="description"
                autoComplete="off"
                rows={3}
                maxLength={1000}
                value={text}
                placeholder="A support bot with 40,000 chats a month and a long system prompt"
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <button type="button" onClick={fill} disabled={!text.trim()}>Fill the form</button>
            <p aria-live="polite">{message}</p>
          </div>
          {lines.map((l, i) => (
            <fieldset key={i}>
              <legend>Workload {i + 1}</legend>
              {l.inferred?.length ? <p>Guessed by AI, please check: {l.inferred.join(", ")}</p> : null}
              <label htmlFor={`workload-${i}-model`}>Current model
                <select
                  id={`workload-${i}-model`}
                  name={`workloads[${i}].modelId`}
                  autoComplete="off"
                  value={l.modelId}
                  onChange={(e) => update(i, { modelId: e.target.value })}
                >
                  {CATALOG.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id}{!isBasePriceVerified(c) ? " (unverified price)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pair">
                <label htmlFor={`workload-${i}-task`}>Task
                  <select
                    id={`workload-${i}-task`}
                    name={`workloads[${i}].task`}
                    autoComplete="off"
                    value={l.task}
                    onChange={(e) => update(i, { task: e.target.value as Line["task"] })}
                  >
                    {TASKS.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label htmlFor={`workload-${i}-quality`}>Quality
                  <select
                    id={`workload-${i}-quality`}
                    name={`workloads[${i}].quality`}
                    autoComplete="off"
                    value={l.quality}
                    onChange={(e) => update(i, { quality: e.target.value as Line["quality"] })}
                  >
                    {QUALITIES.map((q) => <option key={q}>{q}</option>)}
                  </select>
                </label>
                {numbers.map(([key, name]) => (
                  <label key={key} htmlFor={`workload-${i}-${key}`}>{name}
                    <input
                      id={`workload-${i}-${key}`}
                      name={`workloads[${i}].${key}`}
                      type="number"
                      min={0}
                      step="any"
                      autoComplete="off"
                      value={l[key] === 0 && !key.endsWith("Share") ? "" : l[key]}
                      onChange={(e) => update(i, { [key]: parseNumericInput(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
              {lines.length > 1 && <button type="button" className="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
            </fieldset>
          ))}
          <button type="button" className="ghost" onClick={() => setLines([...lines, { ...blank }])}>Add workload</button>
        </div>

        {!valid ? (
          <p className="panel">
            Enter your monthly requests and tokens per request to see savings. Shares must be between 0 and 1.
          </p>
        ) : (
          <section aria-label="Results">
            <div className="panel total">
              <h2>{hasUnverifiedPricing ? "Estimated annual savings (unverified pricing)" : "Verified annual savings"}</h2>
              <div className="big">{usd(saving * 12)}</div>
              <div className="row"><span>Spend now, per month</span><s>{usd(spend)}</s></div>
              <div className="row">
                <span>{hasUnverifiedPricing ? "Estimated optimised, per month" : "Verified optimised, per month"}</span>
                <strong>{usd(spend - saving)}</strong>
              </div>
              {hasUnverifiedPricing && (
                <p>Estimated using unverified third-party prices. Confirm rates on provider pricing pages.</p>
              )}
              {unverifiedCacheExtra > 0 && (
                <p>
                  <strong>Unverified cache estimate (excluded above):</strong> unverified cache rates could save an estimated {usd(unverifiedCacheExtra)} more a month ({usd(unverifiedCacheExtra * 12)} a year).
                </p>
              )}
              {unverifiedBatchExtra > 0 && (
                <p>
                  <strong>Unverified batch estimate (excluded above):</strong> Mistral/Groq batch discounts are unverified. If applied, they could save an estimated {usd(unverifiedBatchExtra)} more a month ({usd(unverifiedBatchExtra * 12)} a year).
                </p>
              )}
              {(unverifiedCacheExtra > 0 || unverifiedBatchExtra > 0) && (
                <p>
                  Combined estimated spend with unverified discounts: {usd(estimatedTotalSpend)} a month ({usd((saving + unverifiedCacheExtra + unverifiedBatchExtra) * 12)} total estimated annual savings).
                </p>
              )}
              {saving < 50 && <p>Your setup is already fairly efficient. Savings are under $50 a month.</p>}
              {saving > 1000 && <p><strong>Meterline could cut this further:</strong> an assumed 20% committed discount would save about {usd(commitmentExtra)} more a month.</p>}
            </div>
            <div className="panel">
              <h2>{hasUnverifiedPricing ? "Where the estimated saving comes from" : "Where the verified saving comes from"}</h2>
              <button type="button" className="ghost" onClick={() => setMonths(months === 1 ? 12 : 1)}>{months === 1 ? "Show yearly" : "Show monthly"}</button>
              {levers.map(([name, value]) => (
                <div key={name}>
                  <div className="row">
                    <span>{name === "caching" || name === "batch" ? `${name} (verified)` : name}</span>
                    <span>{usd(value * months)}</span>
                  </div>
                  <div className="bar" style={{ width: `${saving > 0 ? Math.max(0, value / saving) * 100 : 0}%` }} />
                </div>
              ))}
              {unverifiedCacheExtra > 0 && (
                <div className="row">
                  <span>caching (unverified estimate, excluded)</span>
                  <span>+{usd(unverifiedCacheExtra * months)}</span>
                </div>
              )}
              {unverifiedBatchExtra > 0 && (
                <div className="row">
                  <span>batch (unverified estimate, excluded)</span>
                  <span>+{usd(unverifiedBatchExtra * months)}</span>
                </div>
              )}
            </div>
            {results.map((r, i) => {
              const currentModel = CATALOG.find((c) => c.id === lines[i].modelId);
              const hasUnverified =
                r.hasUnverifiedPricing ||
                (currentModel !== undefined && !isBasePriceVerified(currentModel)) ||
                r.topOptions.some((o) => !isBasePriceVerified(o)) ||
                r.unverifiedCacheExtra > 0 ||
                r.unverifiedBatchExtra > 0 ||
                (lines[i].prefixShare > 0 &&
                  ((r.model.cacheRead !== undefined && !isCacheReadVerified(r.model)) ||
                    (r.routedTo?.cacheRead !== undefined && !isCacheReadVerified(r.routedTo)))) ||
                (lines[i].batchShare > 0 &&
                  (!isBatchDiscountVerified(r.model) ||
                    (r.routedTo !== undefined && !isBatchDiscountVerified(r.routedTo))));
              return (
                <div className="panel" key={i}>
                  <h3>Workload {i + 1}: {lines[i].modelId} to {r.model.id}</h3>
                  <p>{usd(r.spend)} now, {usd(r.optimisedSpend)} {r.hasUnverifiedPricing ? "estimated optimised" : "verified optimised"}. {r.model.id === lines[i].modelId ? "Keep your model and use the pricing levers above." : `${r.model.id} is the cheapest option found at your quality level.`}{r.routedTo ? ` Send easy requests to ${r.routedTo.id}.` : ""}</p>
                  {r.unverifiedCacheExtra > 0 && (
                    <p>Estimated additional savings with unverified cache rates (excluded above): +{usd(r.unverifiedCacheExtra)}/mo.</p>
                  )}
                  {r.unverifiedBatchExtra > 0 && (
                    <p>Estimated additional savings with unverified batch discount (excluded above): +{usd(r.unverifiedBatchExtra)}/mo (estimated spend {usd(r.estimatedOptimisedSpend)}/mo).</p>
                  )}
                  {hasUnverified && (
                    <p>Note: Third-party model prices, unverified cache rates, and Mistral/Groq batch discounts are estimates — confirm on provider pricing pages.</p>
                  )}
                  <div className="scroll">
                    <table>
                      <thead><tr><th>Model</th><th>Quality</th><th>In / out per 1M</th><th>Trade-off</th></tr></thead>
                      <tbody>
                        {r.topOptions.map((o) => {
                          const notes: string[] = [];
                          if (!isBasePriceVerified(o)) notes.push("Unverified third-party price");
                          if (lines[i].prefixShare > 0 && o.cacheRead !== undefined && !isCacheReadVerified(o)) {
                            notes.push("Cache rate unverified");
                          }
                          if (lines[i].batchShare > 0 && (o.batchDiscount ?? 0) > 0 && !isBatchDiscountVerified(o)) {
                            notes.push("Batch discount unverified");
                          }
                          const unverifiedNote = notes.length > 0 ? notes.join(", ") : null;
                          return (
                            <tr key={o.id}>
                              <td>{o.id}{!isBasePriceVerified(o) ? " (unverified)" : ""}</td>
                              <td>{tierName[o.tiers[lines[i].task]]}</td>
                              <td>${o.input} / ${o.output}</td>
                              <td>{o.id === lines[i].modelId ? "No migration work" : "Test on your prompts first"}{unverifiedNote ? ` — ${unverifiedNote}` : ""}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
            <div className="panel">
              <SaveReport lines={lines} offerCall={saving > 1000} title={saving < 50 ? "Tell me when prices drop for my stack" : "Save this report"} />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
