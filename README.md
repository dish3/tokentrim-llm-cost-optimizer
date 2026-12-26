# TokenTrim Live link: https://tokentrim-llm-cost-optimizer-fvb5y78is-myweb2358-8117s-projects.vercel.app/

A web application for estimating LLM API spend and identifying cost reductions across model selection, quality-safe routing, prompt caching, and batch processing.

The deterministic cost engine runs locally in the browser with no login required. Optional server-side endpoints add plain-English workload parsing (Google Gemini) and shareable public reports (Supabase + Resend).

## Features

- **Deterministic cost engine (`src/engine.ts`):** Applies optimization levers sequentially—`downgrade` → `routing` → `caching` → `batch`—on remaining spend so savings are never double-counted and lever totals reconcile exactly with `spend - optimisedSpend`.
- **Quality-enforced routing:** When `quality` is `"good"`, traffic is never routed to Tier 1 (`basic`) models; every model in a routing mix must meet the requested minimum tier.
- **Independent pricing verification (`src/catalog.ts`, `PRICING_SOURCES.md`):** Tracks verification status independently for base input/output rates, cache-read rates, cache-write rates, and batch discounts. Unverified cache rates, unverified batch discounts (Mistral and Groq), and third-party Groq estimates are excluded from verified savings and shown separately as estimates.
- **Committed-capacity separation:** An assumed 20% committed-capacity discount (`commitmentExtra`) is reported separately from headline optimized spend.
- **Plain-English AI intake (`POST /api/intake`):** Parses free-text workload descriptions into validated JSON via Gemini, protected by a 4 KB payload cap, per-IP/global request limits (`public.bump`), and an atomic **$5/day Gemini spend cap** (`public.reserve_budget` / `public.reconcile_budget`).
- **Shareable reports (`POST /api/report`, `/r/[id]`):** Saves workload configurations to Supabase and generates shareable report URLs and Open Graph images. Public `/r/[id]` pages query only `reports.lines` and never expose lead contact details.
- **Resilient local persistence (`src/workload.ts`):** Persists user-entered workloads in versioned `localStorage` (`version: 2`), ignores stale unversioned or malformed entries, and keeps results hidden until at least one complete, valid workload is entered.

## Prerequisites

- **Node.js 22+**
- **Supabase project** *(optional — required only for AI intake rate/budget limits and saved reports)*
- **Google Gemini API key** *(optional — required only for plain-English AI intake)*
- **Resend API key & verified sender domain** *(optional — required only for emailing saved report links)*

## Quick Start

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   Copy `.env.example` to `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   Populate `.env.local` with your credentials (see [Environment Variables](#environment-variables)). Never commit `.env.local` or expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.

3. **Set up Supabase (if using AI intake or saved reports):**

   - For a **new database**, run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor.
   - For an **existing database** that already has `reports`, `leads`, `usage`, and `bump()`, back up your schema and run [`supabase/migrate_budget_and_grants.sql`](supabase/migrate_budget_and_grants.sql).
   - Run [`supabase/verify.sql`](supabase/verify.sql) to confirm Row Level Security is enabled on all tables and `EXECUTE` on `public.bump`, `public.reserve_budget`, and `public.reconcile_budget` is granted exclusively to `service_role`.

4. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`. The core cost calculator works even without external API keys configured; AI intake and report saving return `503` with clear fallback messages when server credentials are missing.

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | For AI intake | Server-only Google Gemini API key |
| `GEMINI_MODEL` | For AI intake | Documented Gemini model ID: `gemini-3.1-flash-lite`, `gemini-4-hydrogen`, or `gemini-4-carbon` |
| `SUPABASE_URL` | For intake limits & reports | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | For intake limits & reports | Server-only service-role key (used for `reports`, `leads`, `usage`, `budget_usage`, and RPCs) |
| `RESEND_API_KEY` | Optional | Resend API key for emailing report links |
| `EMAIL_FROM` | Optional | Verified sender email address for Resend |
| `SITE_URL` | Recommended | Public base URL used in generated report links (defaults to request origin, e.g. `http://localhost:3000`) |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint across `src`, `tests`, and `app` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit and mocked-API test suite |

## Architecture & Modeling Assumptions

- **Cost engine (`src/engine.ts`):** Assumes 30% of `"good"` quality requests can be routed to a cheaper model that still meets the `"good"` tier (`routeShare: 0.3`), 90% cache hit rate on repeated prefixes (`cacheHitRate: 0.9`), 20% committed-capacity discount reported separately (`commitDiscount: 0.2`), and no caching or batching currently in use at baseline.
- **$5/day Gemini spend cap (`src/gemini-budget.ts`):** Reserves worst-case cost in micro-USD before calling Gemini (assuming up to 1 token per character + 256 framing tokens for input, and full `maxOutputTokens = 2000` for output), then reconciles actual `usageMetadata` (including thinking tokens) afterward. Failed calls or responses missing `usageMetadata` retain the conservative reservation so concurrent requests cannot exceed $5/day. Both rate limiting and budget tracking fail closed if Supabase is unavailable.
- **Pricing & tiers:** Model pricing sources, verification flags, and caveats are documented in [`PRICING_SOURCES.md`](PRICING_SOURCES.md). Quality tier placements (`1 = Basic`, `2 = Good`, `3 = Frontier`) are documented in [`MODEL_TIERS.md`](MODEL_TIERS.md).

## Project Structure

```text
app/
  page.tsx                    # Interactive workload calculator & results UI
  SaveReport.tsx              # Report save & email form
  api/intake/route.ts         # Plain-English Gemini intake with $5/day budget cap
  api/report/route.ts         # Report & lead persistence + optional Resend email
  r/[id]/page.tsx             # Public shareable report page (no contact info)
  r/[id]/opengraph-image.tsx  # Dynamic Open Graph summary image
src/
  catalog.ts                  # Model catalog and per-component verification flags
  engine.ts                   # Deterministic sequential cost-optimization engine
  workload.ts                 # Validation, numeric input parsing, versioned storage
  gemini-budget.ts            # Documented Gemini pricing & $5/day reservation logic
  intake.ts                   # Zod schema for AI intake & report payloads
  db.ts                       # Server-only Supabase REST/RPC client & fail-closed allow()
  report.ts                   # Public report loader (queries reports.lines only)
  types.ts                    # Shared TypeScript interfaces
supabase/
  schema.sql                  # Full idempotent database schema & service_role grants
  migrate_budget_and_grants.sql # Migration for existing deployments
  verify.sql                  # RLS and RPC privilege verification queries
tests/
  engine.test.ts              # Cost math, routing quality, and unverified-lever tests
  workload.test.ts            # Form validation and localStorage hydration tests
  catalog.test.ts             # Pricing provenance and verification flag checks
  intake.test.ts              # Zod intake schema tests
  backend.test.ts             # Supabase grants, $5/day cap, API robustness, privacy tests
```

## Additional Documentation

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — System data flow, rate limits, and `$5/day` budget design
- [`PRICING_SOURCES.md`](PRICING_SOURCES.md) — Official pricing references, unverified estimates, and modeling assumptions
- [`MODEL_TIERS.md`](MODEL_TIERS.md) — Model capability tier groupings
- [`TESTS.md`](TESTS.md) — Detailed test suite coverage

## Deployment

Import the repository into Vercel (or any Node 22+ Next.js host), add the environment variables from `.env.example`, and ensure `supabase/schema.sql` (or `supabase/migrate_budget_and_grants.sql`) has been applied to your Supabase database.
