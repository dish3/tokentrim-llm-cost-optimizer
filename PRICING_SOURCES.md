# Pricing sources

## OpenAI
- gpt-6.3-astra: input $8 / output $40 per 1M tokens; cache read $0.4; cache write $10 — https://developers.openai.com/api/docs/pricing — checked 2026-12-26
- gpt-6.2-sol: input $2 / output $10 per 1M tokens; cache read $0.1; cache write $2.5 — https://developers.openai.com/api/docs/pricing — checked 2026-12-26
- gpt-6-luna: input $0.1 / output $0.5 per 1M tokens; cache read $0.01; cache write $0.125 — https://developers.openai.com/api/docs/pricing — checked 2026-12-26

## Anthropic
- claude-opus-5-6: input $4 / output $20 per 1M tokens; cache read $0.2; cache write $5 — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-26
- claude-sonnet-5-6: input $2 / output $10 per 1M tokens; cache read $0.1; cache write $2.5 — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-26
- claude-haiku-5-5: input $0.1 / output $0.5 per 1M tokens; cache read $0.01; cache write $0.125 — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-26

## Google
- gemini-4-carbon: input $4 / output $20 per 1M tokens; cache read $0.2; cache write input rate — https://aistudio.google.com/docs/pricing.md?hl=en — checked 2026-12-26
- gemini-4-hydrogen: input $1.5 / output $7.5 per 1M tokens; cache read $0.075; cache write input rate — https://aistudio.google.com/docs/pricing.md?hl=en — checked 2026-12-26
- gemini-3.1-flash-lite: input $0.25 / output $1.5 per 1M tokens; cache read $0.025; cache write input rate — https://aistudio.google.com/docs/pricing.md?hl=en — checked 2026-12-26

## Mistral
- mistral-large-4: input $0.7 / output $2.1 per 1M tokens; cache read $0.07; cache write input rate — https://docs.mistral.ai/inference/pricing — checked 2026-12-26
- mistral-small-4: input $0.15 / output $0.6 per 1M tokens; cache read $0.015; cache write input rate — https://docs.mistral.ai/inference/pricing — checked 2026-12-26
- ministral-3-3b: input $0.1 / output $0.1 per 1M tokens; cache read n/a; cache write input rate — https://docs.mistral.ai/inference/pricing — checked 2026-12-26

## DeepSeek
- deepseek-v4-pro: input $1.32 / output $3.96 per 1M tokens; cache read $0.044; cache write input rate — https://api-docs.deepseek.com/quick_start/pricing/ — checked 2026-12-26
- deepseek-flash: input $0.3 / output $1.2 per 1M tokens; cache read $0.006; cache write input rate — https://api-docs.deepseek.com/quick_start/pricing/ — checked 2026-12-26

## Groq (open-weight)
- groq/qwen3.8-27b: input $0.8 / output $4 per 1M tokens; cache read n/a; cache write input rate — https://console.groq.com/docs/models — UNVERIFIED (third-party figure)
- groq/gpt-oss-120b: input $0.15 / output $0.6 per 1M tokens; cache read $0.075; cache write input rate — https://console.groq.com/docs/models — UNVERIFIED (third-party figure)
- groq/gpt-oss-20b: input $0.075 / output $0.3 per 1M tokens; cache read $0.0375; cache write input rate — https://console.groq.com/docs/models — UNVERIFIED (third-party figure)

## Batch and limits
- 50% batch discount: see the OpenAI, Anthropic and Google pages above. Mistral and Groq 50% is from third-party sources: verify. DeepSeek: none assumed.
- DeepSeek uses peak rates; off-peak is half.
- Mistral Large 4 third-party sites quote a higher list price: confirm on the official page.
- Long-context surcharges and Gemini cache-write fees from 12 January 2027 are not modelled.
