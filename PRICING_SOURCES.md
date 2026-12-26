# Pricing sources

## Official provider list prices (verified against provider documentation, 2026-12-26)

### OpenAI
Source: https://developers.openai.com/api/docs/pricing
- `gpt-6.3-astra`: input `$8` / output `$40` per 1M tokens; cache read `$0.4`; cache write `$10` (30m); batch discount `50%` (standard tier, short context `<= 272k` input tokens)
- `gpt-6.2-sol`: input `$2` / output `$10` per 1M tokens; cache read `$0.1`; cache write `$2.5` (30m); batch discount `50%`
- `gpt-6-luna`: input `$0.1` / output `$0.5` per 1M tokens; cache read `$0.01`; cache write `$0.125` (30m); batch discount `50%`

### Anthropic
Source: https://platform.claude.com/docs/en/about-claude/pricing
- `claude-opus-5-6`: input `$4` / output `$20` per 1M tokens; cache read `$0.2`; cache write `$5`; batch discount `50%`
- `claude-sonnet-5-6`: input `$2` / output `$10` per 1M tokens; cache read `$0.1`; cache write `$2.5`; batch discount `50%`
- `claude-haiku-5-5`: input `$0.1` / output `$0.5` per 1M tokens; cache read `$0.01`; cache write `$0.125`; batch discount `50%` (prompts up to 100k tokens)

### Google
Source: https://aistudio.google.com/docs/pricing.md?hl=en
- `gemini-4-carbon`: input `$4` / output `$20` per 1M tokens; cache read `$0.2`; cache write input rate; batch discount `50%`
- `gemini-4-hydrogen`: input `$1.5` / output `$7.5` per 1M tokens; cache read `$0.075`; cache write input rate; batch discount `50%`
- `gemini-3.1-flash-lite`: input `$0.25` / output `$1.5` per 1M tokens (text/image/video); cache read `$0.025`; cache write input rate; batch discount `50%`

### Mistral (base rates from official docs; batch discounts unverified)
Source: https://docs.mistral.ai/inference/pricing
- `mistral-large-4`: input `$0.7` / output `$2.1` per 1M tokens; cache read `$0.07`; cache write input rate — **batch discount `50%` UNVERIFIED**
- `mistral-small-4`: input `$0.15` / output `$0.6` per 1M tokens; cache read n/a (official pricing docs list no cached-input price) — **batch discount `50%` UNVERIFIED**
- `ministral-3-3b`: input `$0.1` / output `$0.1` per 1M tokens; cache read n/a — **batch discount `50%` UNVERIFIED**

### DeepSeek
Source: https://api-docs.deepseek.com/quick_start/pricing/
- `deepseek-v4-pro`: input `$1.32` / output `$3.96` per 1M tokens; cache read `$0.044`; cache write input rate; batch discount `0%` (peak rates used conservatively; off-peak is 50% lower)
- `deepseek-flash`: input `$0.3` / output `$1.2` per 1M tokens; cache read `$0.006`; cache write input rate; batch discount `0%` (peak rates used conservatively; off-peak is 50% lower)

### Groq (verified official model)
Source: https://groq.com/pricing (model catalog: https://console.groq.com/docs/models)
- `groq/gpt-oss-120b`: input `$0.33` / output `$0.71` per 1M tokens; cache read `$0.17`; cache write input rate — **batch discount `50%` UNVERIFIED**

---

## Third-party / unverified estimates (do not treat as confirmed official prices)

### Groq (open-weight) — UNVERIFIED
Source URL for manual verification: https://console.groq.com/docs/models
- `groq/qwen3.8-27b`: input `$0.8` / output `$4` per 1M tokens; cache read n/a; batch discount `50%` — **UNVERIFIED (third-party base prices & batch discount)**
- `groq/gpt-oss-20b`: input `$0.075` / output `$0.3` per 1M tokens; cache read `$0.0375`; cache write input rate; batch discount `50%` — **UNVERIFIED (third-party base prices, cache prices, & batch discount)**

---

## Pricing & modeling assumptions
- **Independent verification metadata (`src/types.ts`, `src/catalog.ts`):** Every model carries independent flags for `basePricesVerified`, `cacheReadVerified`, `cacheWriteVerified`, and `batchDiscountVerified`.
- **Verified vs. estimated savings (`src/engine.ts`):** Primary `optimisedSpend` and `levers` (`downgrade`, `routing`, `caching`, `batch`) include **only** verified cache and batch discounts (`cacheReadVerified`, `cacheWriteVerified`, `batchDiscountVerified`). Unverified cache discounts and unverified batch discounts are excluded from primary savings and model ranking, and are reported separately as `unverifiedCacheExtra` and `unverifiedBatchExtra`.
- **Short-context standard tier:** Long-context surcharges (e.g., >272k for OpenAI GPT-6, >100k for Claude Haiku 5.5) and Gemini cache storage/write fees from 12 January 2027 are not modelled.
- **Batch discounts:** OpenAI, Anthropic, and Google 50% batch discounts are confirmed in provider documentation. DeepSeek assumes 0% batch discount and uses peak rates. **Mistral and Groq 50% batch discounts remain marked UNVERIFIED** pending direct confirmation on each provider's pricing page.
- **Sequential optimization levers:** Levers apply in order (`downgrade` -> `routing` -> `caching` -> `batch`) on the remaining spend so savings are never double-counted.
- **Engine assumptions (`src/engine.ts`):** `30%` of `"good"` quality requests routed to a cheaper tier meeting the minimum quality requirement (`routeShare: 0.3`), `90%` cache hit rate on repeated prefixes (`cacheHitRate: 0.9`), and `20%` committed-capacity discount (`commitDiscount: 0.2`) reported separately (`commitmentExtra`) and excluded from headline `optimisedSpend`.
- **Quality tiers (`src/catalog.ts`, `MODEL_TIERS.md`):** Tiers (`1 = Basic`, `2 = Good`, `3 = Frontier`) are coarse capability groupings used for filtering candidates; they are not benchmark scores or official provider rankings.
