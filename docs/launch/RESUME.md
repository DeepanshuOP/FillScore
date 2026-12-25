# Resume bullets and the 60-second summary

Draft for Deepanshu to edit. Updated 2026-12-24: every number below was read again from its source that day.
Each bullet holds **one number**, with its source in brackets: a file in this repository or a command and the date it ran. Every number was
measured by this repository. Change the wording to your own; keep each number tied to its source. FillScore is a student project; no real
user has been scored yet, so no bullet claims users, traffic or revenue.

## AI engineer

- Replaced model-written sentences with typed claims in the Ask feature (the model returns a claim type and the ids of measured values; code
  validates them and writes the sentence): 12 of 12 answers passed every check, against 5 of 12 placeholder answers used unchanged, on 12 fixed
  questions, one demo account, one model, one run each [`ml-service/evals/ask_claims_runs/summary.json`, 2026-11-23; caveats in
  `docs/EVALUATION.md`].
- Built a nine-call language-model audit (four specialists, a prosecution and defence debate, a synthesis) behind placeholder grounding, a
  versioned claim check and a counterfactual verifier; an offline judge found 0 gated violations in 36 recorded runs of 6 invariants each
  [`python ml-service/evals/run_offline.py`, judge run on 2026-11-22 and again on 2026-12-24; `docs/EVALUATION.md`].
- Published the evaluation as a page whose every printed number is checked by a test against result files that CI regenerates from the
  recordings, and made CI fail when any of the prompt and claim-rule versions changes without a result recorded under it: the claim check alone
  has had 5 rule versions (1.0.0 to 1.4.0) [`frontend/app/evals/EvalsView.test.tsx`; `python -m evals.check_versions`;
  `ml-service/evals/results/VERSIONS.json`].

## Software engineer (backend)

- Replaced read-time summing with per-account, per-day aggregates (the old path kept as the test oracle): the whole-history order summary of a
  synthetic 40,000-order account went from one answer in 17,140 ms to 10.6 requests per second at 10 connections, on one laptop
  [`docs/PERFORMANCE.md`, "Order aggregates", 2026-12-05; machine named there; not a production figure].
- Built a MongoDB-backed job queue (leases, fencing by lease owner, exponential backoff, idempotency keys, per-account concurrency through a
  unique partial index) with signed webhooks on top; a retried AI review is now charged to the model budget once: 9 units for a job that
  failed twice and then succeeded, not 27 [`ml-service/tests/test_review_charge_once.py`, `backend/src/jobs/__tests__/reviewCharge.test.ts`,
  2026-12-15].
- Kept 1,922 backend tests green with every exchange key read-only by construction: a key that can trade or withdraw is refused before
  storage, and secrets are AES-256-GCM at rest [backend `npm test`, 203 files, 2026-12-24; `SECURITY.md`].

## Data

- Measured every fill against real public Binance trades that carry the aggressor side (the last buyer- and seller-initiated print before the
  fill, each at most 5 s old): the demo account `demo-moderate` has 607 fills in 245 orders measured against January 2024 data
  [`docs/STATUS.md`; `ml-service/demo_v2/out/manifest.json`].
- Fitted a cost-against-expectation model (square-root impact on public prints, with 90% intervals per order) whose intervals covered 0.894 to
  0.948 of held-out days in all 16 symbol-by-size cells, without tuning to the target [`docs/milestones/M3.md`].
- Proved two code paths equal with a property test: 40 random accounts from a seeded generator, random windows cut at the millisecond,
  dollar sums equal within 1e-6, and a deliberate fault makes it fail
  [`backend/src/services/orderAggregates/__tests__/orderAggregates.property.test.ts`; `docs/PERFORMANCE.md`].

## Web developer

- Built a Next.js 16 and React 19 interface (receipts per order, a chart of the public trades around each demo order, saved views, a period
  picker) covered by 1,640 unit tests and 195 browser tests [frontend `npx vitest run` and `npm run test:e2e`, 2026-12-24].
- Made the browser print only numbers the server computed: the AI review page states its scope from two served counts ("BTCUSDT only: 344 of the
  account's 607 fills"), and a browser test reads it from the real stream [`frontend/e2e/council-demo.spec.ts`; `docs/research/LOG.md` §AH].
- Kept the public demo open while the free API server sleeps (waking it took more than 20 seconds): the site stores the API's own answers for 3
  demo accounts, a test fails when a stored answer differs from what the API code returns, and a browser suite opens every demo page with the
  API switched off [`backend/src/demoAnswers/`; `npm run test:asleep`, 2026-12-24].
- Drew one real day of 2,071,461 public Binance trades as a chart that zooms from 24 hours to one second, from tiles cut offline from Binance's
  public file [`frontend/public/trade/manifest.json`; `frontend/app/ui/v8/inspector/`].
- Checked signed reports in the browser without uploading them: Ed25519 over a manifest of SHA-256 hashes, and an end-to-end test records
  every request the page makes and finds 0 that carry the file [`frontend/e2e/verify-pack.spec.ts`].

## Product

- Defined the product around 8 invariants (audit the past, no model-written numbers, read-only keys, immutable provenance, frozen published
  grades, no fabricated data, correlation not causation, free tier first) and enforced them in tests and a guard hook
  [`docs/agent/MASTER_BRIEF.md`, "Invariants"; `CLAUDE.md`].
- Found and fixed a scope error before launch: the AI review audited one symbol while every other screen covered the account, so its notes
  quoted 344 of 607 fills; the page now says so [`docs/research/LOG.md` §AH].
- Wrote the launch pack with a stated baseline of 0 real users scored, and a one-command validation for the first real account that changes
  only named README lines when it passes [`docs/launch/REAL_ACCOUNT_RUNBOOK.md`; `ml-service/scripts/validate_real_account.py`].

## Facts I can say in an interview

Each is true on 2026-12-24 and has a source; say the limit with the fact.

- The spread is measured, not estimated: Binance's public trades carry the aggressor side (`docs/methodology/`).
- A language model never writes a number a user sees; in Ask the model returns typed claims and code writes the sentence (ADR-0018,
  `docs/research/decisions/ADR-0018-structured-claims.md`).
- 12 of 12 typed answers against 5 of 12 placeholder answers: one account, one model, one run per question, so it shows the mechanism works,
  not how often (`docs/EVALUATION.md`).
- The evidence-citation measure misses on 18 of 18 recorded runs in both arms; it is reported, not hidden (`docs/EVALUATION.md`).
- Scoring v1 is frozen; three locked demo grades (95.885 A, 84.809 B, 60.675 C) are asserted by a test (`gradeInvariance.test.ts`).
- Signed reports verify offline with Node's built-in crypto only (`scripts/verify_evidence_pack.mjs`).
- Aggregates: 0.1 to 10.6 requests per second for the whole-history summary on one laptop; the orders ledger is still slow, one answer in
  18.5 s (`docs/PERFORMANCE.md`).
- A failed and retried AI review is charged once per job (F1 of the order of 2026-12-07, tests named above).

## Do not claim

- **Real users.** No real user has been scored yet. Change this only after `REAL_ACCOUNT_RUNBOOK.md` passes, and then say "one account, my own".
- **That the demos are real traders.** The three demo accounts are synthetic trader behaviour on real January 2024 Binance prices.
- **A general cost model.** The expected-cost model is fitted on one month of data (January 2024) and four symbols.
- **Production performance.** Every performance number is from one laptop, with the load tool, server and database on the same machine.
- **That the nine-call Council beats a single call.** That comparison is small, on synthetic users, and its re-recording is parked.
- **Compliance.** The evidence pack "supports your documentation"; it does not make anyone compliant with MiCA or SEC Rule 605.
- **Package users.** `fillscore-metrics` 1.0.0 is on PyPI and `fillscore-mcp` 0.2.0 is on npm (read 2026-12-24 and 2026-12-25); say that they are published,
  not that anyone uses them.
- **That the measured score separates the demo traders.** All three have a measured A (93.4 to 94.3, `ml-service/demo_v2/out/grades_v2.json`).

## The 60-second spoken summary

"FillScore is an independent auditor for crypto trades. It looks at orders that already happened and asks how well they were executed. You connect an
exchange key that can only read. FillScore compares each fill with the real public trades from that second, and shows what the order cost: the spread,
how far the price moved, the fees, and what orders that never filled cost.

Three rules shaped it. It audits the past and never predicts or advises. A language model can explain a finding, but every number comes from code that is
tested. And you can check the result without trusting me: scores have a version and a hash, and the signed evidence packs can be checked in the browser or
with one Node script.

It runs on free hosting with an Express service, a Python service and a read-only MCP server. I have three demo accounts with synthetic traders and real
prices. No real user has been scored yet, and I say that on the page. The part I am proudest of is that I wrote down the weak results too."
