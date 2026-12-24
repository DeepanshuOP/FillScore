# Real-account runbook

For Deepanshu, after the first sync of their own Binance trades. Written 2026-12-15; the page names were checked against the current design on
2026-12-24. It closes M1's open check, "one real account scored
under v2" (`docs/agent/MASTER_BRIEF.md`, "Real data without real trades"). The sync in step 1 is the app's normal write of
your own trades; nothing else in this runbook writes. The pages only read, and the validation script copies the account into an in-memory
database and refuses every write to the real one.

Until this runbook has passed once, every launch text says "no real user has been scored yet". After it passes, only the lines listed in
step 5 change, and only with the numbers the script printed.

## 0. Before you start

- Trades exist on the account: at least one filled order on Binance spot. A grade needs at least 20 measured fills (Scoring v2 minimum
  sample; below that the page and the script say "insufficient data", which is a correct result, not a failure). Cost against expectation
  needs at least 20 market orders that the model prices (it was calibrated on four symbols in January 2024: `docs/milestones/M3.md`).
- The key is read-only. FillScore refuses a key with trading or withdrawal rights before it stores anything.
- The script reads public trades from Binance's public REST endpoint (`measure/service.py`, `rest_source`; no key), so it needs network
  access to Binance.

## 1. Sync

1. Log in at <https://fill-score-kappa.vercel.app>. The first request can take a minute: only the demo pages answer while the free API server
   sleeps. On Home, the card "Set up FillScore" leads to **Connect an exchange**: connect Binance with the read-only key.
2. Start the sync from the same card (**Sync your orders**). It runs as a background job; the page shows its state.
3. When the sync ends, Home shows "Data last synced" with the time.

If the sync ends `failed`, read the status line and Settings, Usage. The scheduled re-sync skips an account whose last sync failed in the
last 6 hours (`FAILED_BACKOFF_MS`, `backend/src/services/resyncScheduler.ts`); a sync you start yourself is not held back by it.

## 2. Pages to check, in this order

For each page, write down what it printed (step 4 says where). A value that could not be measured must read "insufficient data", never 0.

| Page | Click | Check |
|---|---|---|
| Home | sidebar, Home | No "Demo account" line at the top; the page header has the small label "Your exchange data". The card "Grades" shows "Measured grade" with "Range from the measurement" (a 95% range), or says that there is no grade and why (fewer than 20 measured fills). A real account has no "Earlier rule-based grade" unless an audit was run. |
| Home, Ask | the card "Ask about your past orders", **Which orders cost the most?** | An answer whose figures match Orders; the order ids under "Open the receipt of an order" open those receipts. It uses two of the day's model calls. |
| Costs | sidebar, Costs | "Total cost", and beside it "Fees", "Unfilled orders (modelled)" and the filled orders' execution in dollars. Each part is either a dollar figure or "insufficient data". |
| Orders | sidebar, Orders, then click one order row | The receipt opens. Each figure names its stored source. A real account's receipt has no "Public trades around this order" chart (only demo orders store the public trades beside the order); that is expected. |
| Fills | sidebar, Fills | The "Symbol" filter lists the symbols you traded and no other. The "Against public trades" column has a value or "insufficient data: <reason>" for each fill, and the "Public-trade coverage" tile reads "N of M fills". |
| Flagged orders | sidebar, Flagged orders | Three rules with their counts, and the orders that met one; select a rule to list only its orders. With fewer than 20 measured orders the page says what is missing. The buttons "Mark reviewed" and "Dismiss" work (a demo has none). |
| Reports | sidebar, Reports, "Scorecard report", **Download** | A signed report downloads (a real account can sign; a demo cannot). |
| Verify | open `/verify`, **Choose a report file**, and paste the fingerprint from `curl https://fillscore-api.onrender.com/api/evidence/public-key` under "Trusted key" | "VALID, Signed by the trusted key". Then change one digit in the file and check again: "INVALID, At least one check failed", with the file named. |

## 3. Run the validation script

Find your account id: Settings, Data and privacy, "Download my data". Every trade in the downloaded JSON carries `accountId`.

```bash
cd ~/FillScore/ml-service
.venv/bin/python scripts/validate_real_account.py --account <your accountId>
```

The address of the database comes from the script's own environment loader (`env_report.load_and_report`, which reads `ml-service/.env`
and then `backend/.env` with python-dotenv). Do not type the address on the command line and do not `source` an env file in a shell; the
script prints only variable names. It reads the account's trades, orders and fee snapshots, copies them into an in-memory database (the real
database is wrapped so any write raises `PermissionError`), measures every fill against public Binance trades (no key), scores the account
under the current Scoring v2 version and recomputes the integrity hash. It refuses a `demo-*` account.

**Passes when:** the exit code is 0. That means `identity failures: 0` (for every measured fill and horizon, effective half-spread =
realized spread + price impact, within a relative tolerance of 1e-9, `IDENTITY_TOL` in `measure/metrics.py`) and `integrity check: matched`. Exit code 1 means one of the two failed; exit code 2 means
`MONGODB_URI is not set` (the loader found no address).

## 4. What to record

Copy the script's whole output (it holds no secret and no address) into a new section of `docs/research/LOG.md`, with:

- the date and the commit the script ran from (`git rev-parse --short HEAD`);
- the account id shortened to its first 6 characters (the full id is not needed in a public file);
- these lines of the output, unchanged: `fills measured: N of M`, `not measured: ...`, `identity failures: ...`,
  `taker fills below the tick floor ...`, `orders measured ...`, `scoring version: ...`, the component lines, the `grade:` or
  `no letter grade:` line, the four `==` sections, and `integrity check: ...`;
- for each page of step 2: what it showed, and anything that read 0 where it should read "insufficient data";
- the date range of the trades and the symbols.

Then add one line to `docs/PROGRESS.md` ("Real-account validation: passed on <date>, commit <hash>, see LOG §<section>"), and mark M1's
real-account check done in `docs/ROADMAP.md`.

A `taker fills below the tick floor` count above 0 is not a failure: those are taker fills recorded as better than the opposite proxy, and
each is worth one look in Fills. Write the count down either way.

## 5. README lines that change when it passes

Change only these, and quote the numbers from the script's output with the date. Leave every other limit as it is.

| File | Text today | After a pass |
|---|---|---|
| `README.md`, "Engineering highlights", first paragraph | "Nothing here is a claim about production traffic or about real users: none has been scored yet." | "One real account (the author's own) was scored on <date>: N of M fills measured, identity failures 0, integrity hash matched (`validate_real_account.py`, `docs/research/LOG.md` §<section>). Nothing here is a claim about production traffic." |
| `README.md`, "In more detail", last line | "No real user has been scored yet." | "One real account, the author's own, has been scored (<date>); no other user has." |
| `README.md`, "What it does not do", first item | "No real user has been scored yet. The first real-account validation is a one-command harness ... that waits for real trades." | "Only one real account, the author's own, has been scored (<date>, `docs/research/LOG.md` §<section>). One account is a check that the pipeline works on real data, not a measure of how traders fare." |
| `docs/launch/RESUME.md`, "Do not claim" | "No real users." | Keep "no users" (one account is the author's own); add the validation as an interview fact with its date. |
| `docs/launch/LAUNCH_POSTS.md` | "No real user has been scored yet." in each post | "One real account, my own, has been scored; no other user has." |

If the script fails, do not change any of these lines. Record the failure the same way (step 4) and open an item in `docs/PROGRESS.md`.

## 6. What this does not show

One account, one person's trading, a short period. It shows that measurement, scoring and the integrity hash work on real exchange records.
It does not show how good the scores are for traders in general, and no launch text may say so.
