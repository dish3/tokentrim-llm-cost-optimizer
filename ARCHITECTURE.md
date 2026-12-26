# Architecture
```mermaid
flowchart LR
  U[Browser: form + engine] -->|description| I[/api/intake/] --> G[Gemini]
  U -->|lines + email| R[/api/report/] --> D[(Supabase)]
  R --> M[Resend]
  P[/r/id + OG image/] --> D
```
## Data flow
1. The user types a description. The server checks limits and input length, then asks Gemini for JSON.
2. The JSON is validated with Zod. On any failure the manual form stays in use.
3. The user reviews the values. The engine runs in the browser.
4. On save, the server validates the lines again and stores them. The public page recalculates from them.

## Stack
Next.js gives pages, server routes and OG images in one deployment. TypeScript and Zod keep inputs typed. Supabase is Postgres over REST.

## LLM cost and latency
1,000 characters of input, 2,000 output tokens, 15 s timeout, 5 calls per IP and 100 in total per day. This caps calls, not dollars: check the worst case against your model's price.

## At 10,000 reports a day
- Store computed results and the price version with each report, so old links don't change when prices do.
- Cache report pages and OG images.
- Queue emails with retries.
- Move rate limiting to an edge store and add bot protection.
- Raise the global limits (today: 80 saves a day).
