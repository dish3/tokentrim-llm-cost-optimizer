import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDbConfigured } from "../../../src/db";
import { loadReport } from "../../../src/report";

type Props = { params: Promise<{ id: string }> };
export const metadata: Metadata = { title: "LLM savings report", twitter: { card: "summary_large_image" } };

export default async function Report({ params }: Props) {
  if (!isDbConfigured()) {
    return (
      <main>
        <div className="brand">TokenTrim</div>
        <h1>Saved reports are unavailable</h1>
        <p className="panel">Database storage is not configured on this server.</p>
        <a href="/">Check your own workload</a>
      </main>
    );
  }
  const report = await loadReport((await params).id);
  if (!report) notFound();
  const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return (
    <main>
      <div className="brand">TokenTrim</div>
      <h1>This workload could save</h1>
      <div className="big">{money(report.saving * 12)}</div>
      <p className="lead">a year, or {money(report.saving)} a month. Estimates from list prices.</p>
      {report.items.map(({ line, result }, i) => (
        <div className="panel" key={i}>
          <h2>{line.modelId} to {result.model.id}</h2>
          <div className="row"><span>Requests per month</span><span>{line.requests.toLocaleString("en-US")}</span></div>
          <div className="row"><span>Tokens in / out</span><span>{line.inputTokens} / {line.outputTokens}</span></div>
          <div className="row"><span>Spend now</span><s>{money(result.spend)}</s></div>
          <div className="row"><span>Optimised</span><strong>{money(result.optimisedSpend)}</strong></div>
        </div>
      ))}
      <a href="/">Check your own workload</a>
    </main>
  );
}
