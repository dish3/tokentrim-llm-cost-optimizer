import { ImageResponse } from "next/og";
import { loadReport } from "../../../src/report";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const report = await loadReport((await params).id);
  const text = report ? `Save $${Math.round(report.saving)} a month` : "LLM Cost Optimizer";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center",
      background: "#0f172a", color: "white", fontSize: 80 }}>{text}</div>, size);
}
