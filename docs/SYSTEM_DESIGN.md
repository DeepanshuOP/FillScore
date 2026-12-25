# System design

How FillScore is put together, why, and where it stops scaling. This page summarises; the authoritative description of what is in the code is
[`ARCHITECTURE.md`](../ARCHITECTURE.md) (its route table is checked against the running app by a test). Every number below names its source.

FillScore grades **past** crypto execution quality. It never predicts, signals or advises, and no number reaches a user from a language model.

## 1. Services

| Service | Stack | Owns | Hosted on |
|---|---|---|---|
| Frontend | Next.js 16, React 19, TypeScript | pages, auth state, SSE client of the Council, in-browser check of evidence packs | Vercel |
| Backend (:3001) | Node 26, Express, Mongoose, zod | accounts and sessions, exchange sync, v1 scoring, the audit and explain read routes, evidence packs, API keys, PDF and CSV | Render |
| ml-service (:8000) | Python 3.11, FastAPI, numpy | measurement v2, scoring v2, expected cost, the Council and Ask, the broker-file check, the evaluation harness | Render |
| MCP server | Node 22 or later, MCP SDK, stdio | seven read-only tools over the API, a scorecard MCP App | the user's machine |
| `fillscore-metrics` | Python, no dependencies | the measurement formulas, generated from the ml-service code | PyPI (1.0.0, read 2026-12-15: `https://pypi.org/pypi/fillscore-metrics/json`; release steps in `docs/RELEASE.md`) |
| Database | MongoDB Atlas, database `fillscore` | everything persisted | Atlas free tier |

Source: `ARCHITECTURE.md` §1, §2, §3, `docs/DEPLOY.md`. The diagram is at the top of the README.

## 2. Data flow

1. **Connect.** A user adds an exchange key. The backend asks the exchange what the key may do and **refuses a key that can trade or withdraw**
   before anything is stored (fail closed; `services/keyValidation`). Secrets are stored AES-256-GCM encrypted and never returned or logged.
2. **Sync.** The backend reads the account's orders, fills and commission rates through a host allow-list (https only, no redirects) and a
   request-weight governor that pauses on a 418 or 429 and remembers the pause across restarts. Rows land in `trades`, `orders`, `fee_snapshots`.
   A duplicate-key answer from a racing insert counts as "already stored".
3. **Measure.** After a sync the backend calls the ml-service with a short-lived service token (`typ: measure`). The job is idempotent: the
   trade rows are its outbox (ADR-0011). It reads public market data (data.binance.vision daily files with mandatory checksums, REST aggTrades
   windows with a gap check, public 1-minute klines), measures each fill and order, and stores one `order_measurements` row per order with the
   lineage of the files it used (name and SHA-256).
4. **Score.** The ml-service scores the account under a committed version file (`scoring_v2/versions/v2.3.0.json`, ADR-0010) and stores the result
   in `scores_v2` with an integrity hash. `GET /api/audit/verify` recomputes the hash from the stored inputs.
5. **Read.** The backend serves the stored measurements. Order summary, ledger and cost-per-day are computed on read for a time window
   (`services/window.ts`: an order belongs to a window by its placement time, its fills follow it). The evidence pack signs a manifest of every
   file with its SHA-256 (Ed25519) and can be checked offline.
6. **Explain.** The Council, Quick audit and Ask run in the ml-service over deterministic metric packets; see [`AI_ARCHITECTURE.md`](AI_ARCHITECTURE.md).

Identity is always taken from the login token or a personal API key, never from a parameter. The one parameter that selects an account is
`userId=demo-*`, and only the three known demo slugs are accepted; demo accounts are read-only (`ARCHITECTURE.md` §1).

## 3. Decisions that shape the design

| Decision | Why | Where |
|---|---|---|
| Compute, then judge: code computes every number, models write placeholders | free-tier models invent or mis-copy numerals (a model wrote "42.6% … {{key}}") | ADR-0002 |
| Provenance is set once (`dataSource: 'synthetic-demo' \| 'real-user'`) and enforced by the schema | a demo must never pass as a real result | `ARCHITECTURE.md` §5 |
| Published grades never change: scoring v1 is frozen, new scoring is a separate, versioned score | a grade a user has seen must not move silently | three locked demo grades asserted by `backend/src/scoring/__tests__/gradeInvariance.test.ts` |
| Score versions live in the repository as files with a hash | a score can be recomputed and checked later | ADR-0010 |
| Measurement is an idempotent job over an outbox, authenticated by a service token between the services | retries cannot double-count; only the backend can start a measurement | ADR-0011 |
| API keys are read-only, scoped, hashed, expiring, and never reach the routes that read a login token | an AI client can read measurements and nothing else | ADR-0016; scopes added 2026-12-04 (`docs/PROGRESS.md`) |
| Free tier first: free LLM tiers routed by a config file, a run budget that refuses a run rather than degrade it mid-run | cost to run is $0; a mid-run 429 would silently turn verdicts into defaults | `ml-service/config/llm_routes.yaml`, `config/budget.py` |
| Correlation, never causation in every sentence shown | "the price moved with your trade" is what the data shows | claim rules, `agents/claims.py` |

## 4. Scaling limits

**Measured** (Phase B, [`PERFORMANCE.md`](PERFORMANCE.md)): one laptop (Core i5-1235U, 12 GiB, WSL2), the production build, a local MongoDB 8.2.6,
autocannon 9.0.0, one synthetic account of 40,000 orders and 100,000 fills. These are comparisons between versions of the code, not a capacity
figure for the hosted service.

- The **fills page** went from 2.1 to 29.9 requests/s at 10 connections after compound indexes and removing a full read for the coverage count and an in-memory sort (the keyset cursor is a separate row: 29.0 requests/s)
  (p50 4,206 ms to 326 ms). It then stayed at about 30 requests/s from 10 to 100 connections; what caps it was not profiled.
- The **whole-history order summary and ledger** read an account's entire history into the server and sum it in JavaScript. At this size one
  answer took about 15 to 20 s and 50 simultaneous requests exhausted the 2 GB heap and ended the process. Phase B left this unchanged.
  **Changed 2026-12-05 for the summary** (not the ledger): precomputed per-day aggregates (`ARCHITECTURE.md`, "Order aggregates"). Same machine and data,
  re-measured: the whole-history summary went from 0.1 requests/s (one answer in 17 s, process dead at 50 connections) to 10.6 to 11.5 requests/s with
  the process alive at 10, 50 and 100 connections, though p50 is still 3.1 to 3.6 s at 50 and 100 connections. The ledger is unchanged and still
  gives no answer in 20 s at 50 connections (`PERFORMANCE.md`, "Order aggregates").
- The **windowed** summaries (a month) stayed alive where they had died, at about 1 to 4 requests/s with p95 of 16 to 19 s at 50 and 100 connections.
  After the aggregates they run at 81 to 151 requests/s on the same machine (month summary 115, with compare 88, cost-by-day 131 to 151), p95 under 1.7 s.
- Not measured: Atlas network latency, the frontend, the ml-service, production traffic.

**By design, per instance** (`ARCHITECTURE.md` §7): rate limiters, the API-key limiter, the CSV-check budget and the Council run budget live in
memory; the scheduled re-sync runs only while the free instance is awake; the Council's resumable stream keeps events in one process (at most 32
runs, 300 events each), so a restart loses unfinished runs and a second instance would not know them. More than one instance needs a shared store
(ROADMAP G1). The exception is the Binance pause, stored in `binance_pauses`.

**Limits of the data:** the cost-versus-expected model is fitted on January 2024 only; measurement is built for Binance (Bybit and OKX fills
are synced, their orders are not measured yet); no real user has been scored yet.

## 5. What was chosen not to be built, and why

| Not built | Reason |
|---|---|
| Perpetual funding costs | the read-only-key rule (README "What it does not do"; reasons in `docs/milestones/M6.md`, `M7.md`) |
| An EVM DEX wallet audit | the detector is unvalidated (same sources) |
| Cryptographic proof of where trades came from (zkTLS) | the protocol is unfinished; assessed in `docs/research/ZKTLS_FEASIBILITY.md` |
| Predictions, signals, advice, "could save" copy | the legal and product line between an audit and investment advice (`CLAUDE.md` rule 1) |
| An LLM that writes a number | rule 2; numbers come from code or are dropped |
| Billing and per-plan quotas | no Stripe account exists; the prepared code answers 404 while off (`ARCHITECTURE.md` §7) |
| Council replay | runs are persisted, not replayable (`ARCHITECTURE.md` §7) |
| Encryption-key rotation tooling | ROADMAP G4 |
| A shared store for limiters and budgets | one free instance today (ROADMAP G1) |
| Aggregated whole-history orders ledger | the summary reads aggregates since 2026-12-05; the ledger still builds one row per order (`PERFORMANCE.md`) |
| Writes through API keys | a key is read-only by design; routes that read a login token refuse it, and the three write routes that go through `resolveAccount` are tested to answer 403 |
