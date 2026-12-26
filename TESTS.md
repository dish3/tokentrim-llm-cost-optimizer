# Tests
Run all: `npm test`

| File | Covers |
|---|---|
| tests/engine.test.ts | Current spend |
| | Frontier work stays on a frontier model |
| | Downgrade when "cheapest" is allowed |
| | Levers are not double-counted |
| | No invented savings for an efficient setup |
| | Unknown model is rejected |
| tests/intake.test.ts | Valid AI output is accepted |
| | Non-JSON is rejected |
| | Out-of-range values are rejected |

Not covered by automated tests: API routes, database, email, UI.
