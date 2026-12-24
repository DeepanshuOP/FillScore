# Longer walk-through (3 to 4 minutes, for interviews)

*Rewritten 2026-12-24 for the current design. Record the two-minute video from `docs/launch/VIDEO_SCRIPT.md` first: its checklist, its labels and
its "What not to say" apply here too. The scenes below are added after its scene 8. Every sentence is a statement the product supports today;
the limits scene is part of the walk-through, not an apology.*

| Scene | On screen | Say (plain, past tense, no advice) |
|---|---|---|
| Both grades (0:20) | Home of `demo-moderate`, the card **Grades**: "Measured grade" A, 93.4 and "Earlier rule-based grade" B, 84.8 | "Two scores that measure different things. The earlier one is frozen, so a published grade never changes silently." |
| How the grade is made (0:30) | `/how-it-works`, then `/methodology` | "One order, step by step. The method page is generated from the code that scores accounts." |
| The AI review and its scope (0:25) | sidebar, **AI review**; read the scope line aloud: "BTCUSDT only: 344 of the account's 607 fills" | "The review reads one symbol and says so. A demo shows a recorded run; nothing is called live." Do not describe its notes as findings about the whole account. |
| Check an exchange export (0:20) | sidebar, **Check an exchange export**; click **Try the sample file** | "This works without an account. The sample file's fills are compared with the public price at their second. Nothing is stored." |
| The limits, always last (0:25) | The README section "What it does not do" | "No real user has been scored yet. The cost model is fitted on January 2024. The Kraken reading has not met a real file. Funding costs and a DEX audit are not built." |

## Optional scenes, only after they have been tried

- The MCP scorecard in a client that supports MCP Apps (not yet tried in a real client).
- The broker-file check with a real Kraken export (none exists yet).
- A real account's first score (`ml-service/scripts/validate_real_account.py`). This is the strongest scene once it exists. A recording of a real
  account must be blurred or made from a test account.

Numbers above: `ml-service/demo_v2/out/grades_v2.json` (93.4), `backend/src/scoring/__tests__/gradeInvariance.test.ts` (84.8),
`ml-service/demo_v2/out/demo-moderate/trades.json` (607 fills, 344 on BTCUSDT).
