# Tests
Run all: `npm test` (Vitest)

| File | Covers |
|---|---|
| `tests/engine.test.ts` | Current spend calculation |
| | Frontier work stays on a frontier model |
| | Downgrade when "cheapest" is allowed |
| | Sequential levers (no double-counting) and lever reconciliation (`sum(levers) === spend - optimisedSpend`) |
| | Routing quality enforcement (`good` never routes to `basic` tier 1) |
| | Unverified cache and batch discounts excluded from primary savings and ranking; tracked separately without double-counting |
| | Provider-specific behavior (DeepSeek 0% batch, Groq GPT-OSS 120B official cache/base pricing, unverified Groq pricing flag) |
| | Zero-volume safety and rejection of unknown models, negative/non-finite inputs, and out-of-range shares |
| `tests/workload.test.ts` | Empty initial workload and validation rules (zero requests, negative tokens, invalid shares, empty second workload) |
| | Numeric input parsing (`""` -> `0`, no `NaN`) |
| | Versioned `localStorage` persistence, stale unversioned data rejection, hydration ordering, and clearing/deleting workloads |
| `tests/catalog.test.ts` | Catalog numeric sanity, Mistral Small 4 cached-input removal, Groq GPT-OSS 120B official pricing, and independent verification flags |
| `tests/intake.test.ts` | Valid AI intake JSON acceptance (including input-only workloads) |
| | Rejection of non-JSON, out-of-range shares, non-positive requests, negative tokens, and zero total tokens |
| `tests/backend.test.ts` | `supabase/schema.sql` `service_role` execute grants for `bump`, `reserve_budget`, and `reconcile_budget` |
| | Fail-closed `allow()` behavior on denied, non-boolean, and erroring DB responses |
| | `$5/day` Gemini budget cap: documented model pricing lookup, reservation below cap, exhaustion rejection (`429`), concurrency enforcement (`<= $5`), `usageMetadata` reconciliation, and retention of conservative reservation on Gemini/DB failures |
| | API robustness: intake 4KB payload limit (`413`), unsupported `GEMINI_MODEL` rejection (`503`), Resend timeout/error isolation after DB save, and public `loadReport` privacy (queries only `reports.lines`, never exposes `leads` email/company) |

Note: `tests/backend.test.ts` mocks `fetch` for Supabase, Gemini, and Resend HTTP calls; live external integrations require `.env.local` credentials and applying `supabase/schema.sql` in Supabase.
