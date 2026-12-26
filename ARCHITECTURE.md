# Architecture
```mermaid
flowchart LR
  U[Browser: form + engine] -->|description| I[/api/intake/] --> G[Gemini]
  I -->|bump + reserve/reconcile_budget| D[(Supabase)]
  U -->|lines + email| R[/api/report/] --> D
  R --> M[Resend]
  P[/r/id + OG image/] --> D
```
## Data flow
1. The user types a description (up to 1,000 characters, 4,096-byte body limit). `/api/intake` validates configuration (`GEMINI_API_KEY`, documented `GEMINI_MODEL`, Supabase), enforces per-IP/global request limits (`public.bump`), atomically reserves worst-case daily spend (`public.reserve_budget`), and calls Gemini.
2. Gemini responses are schema-validated (`candidates[0].content.parts[0].text` + `intakeSchema`), actual `usageMetadata` token cost is reconciled (`public.reconcile_budget`), and on any error the manual form stays in use.
3. The user reviews the values. The cost engine (`src/engine.ts`) runs deterministically in the browser and separates verified savings from unverified third-party estimates.
4. On save (`/api/report`), the server validates contact + lines, checks `public.bump`, stores `reports` (`lines`) and `leads` (contact fields) in Supabase, and sends the report link via Resend (10 s timeout; email failures do not fail the save). Public `/r/[id]` and its OG image query only `reports.lines`.

## Stack
Next.js App Router provides pages, server routes, and OG images in one deployment. TypeScript and Zod validate inputs and API responses. Supabase provides PostgreSQL over REST with RLS enabled on all tables and `service_role`-only RPCs.

## LLM spend cap, rate limits, and assumptions
- **Request limits (`public.bump`):** 5 intake calls/IP/day and 100 intake calls/day globally; 3 report saves/IP/day and 80 saves/day globally. Fails closed on DB errors or non-boolean results.
- **$5/day Gemini spend cap (`public.reserve_budget` / `public.reconcile_budget`):**
  - Stored in `budget_usage` as integer micro-USD (`1 USD = 1,000,000 microusd`, daily cap `5,000,000`).
  - Documented model pricing comes from `CATALOG` / `PRICING_SOURCES.md` (`gemini-3.1-flash-lite`: $0.25/$1.50, `gemini-4-hydrogen`: $1.50/$7.50, `gemini-4-carbon`: $4.00/$20.00 per 1M tokens). Unknown/unpriced `GEMINI_MODEL` values fail closed (`503`).
  - **Conservative pre-call reservation:** assumes up to 1 token per character + 256 framing tokens for input and full `maxOutputTokens` (`2,000`) for output. Concurrent requests atomically compete in PostgreSQL `INSERT ... ON CONFLICT DO UPDATE WHERE microusd + amount <= cap`.
  - **Reconciliation & failure handling:** after a valid response, `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`, `totalTokenCount`) adjusts the reservation via `reconcile_budget`. If Gemini fails or `usageMetadata` is missing/invalid, the full conservative reservation is kept so concurrent failures cannot exceed $5/day.

## At 10,000 reports a day
- Store computed results and pricing version snapshots with each report so historic links stay immutable when catalog prices change.
- Cache report pages and OG images.
- Queue emails with retries.
- Move per-IP rate limiting to an edge store and add bot protection.
- Raise the global save limit (currently 80 saves/day).
