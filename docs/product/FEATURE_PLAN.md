# Feature plan, December 2026

Written 2026-12-15 for the order of 2026-12-16 (Phase 4). Inputs: `docs/SRS.md` (what exists), `docs/research/COMPETITORS-2026-12.md` (what the market shows),
`docs/AUDIT-2026-12.md` (what to fix first). Every persona claim points to a source in the competitor document (section number in brackets). Nothing in a
persona is a quotation: no direct forum thread was found for any of them (competitor document, section 0).

Rules that bound every candidate (they are the invariants of `CLAUDE.md`): audit the past only; a language model never writes a number; read-only keys;
provenance is visible; published grades do not change; a value that cannot be measured says so; correlation, not causation; free tier first.

## 1. Personas

### (a) The client

**Retail or semi-pro trader.**
- Goal: know what each order really cost beyond the posted fee, and whether the account was charged the fee tier it held.
- Pains: platforms do not show exact post-trade slippage (Kraken Learn summary [competitor doc 6]); journals ask the trader to log planned against actual fill by hand (TradeZella guide, 2026-04-29 [3, 6]); tax trackers show gains and fees as cost accounting, not a market benchmark [2]; exchange history is short and per symbol, so a plain export misses fills (Binance 24-hour windows, Bybit 7 days, OKX 3 months [4]).
- Workarounds today: spreadsheets, hand logs, a developer's SQL recipe (QuestDB) or a do-it-yourself recipe from a data vendor (CoinAPI, Amberdata) [1, 6].
- Will not: give a stranger write access to an exchange. Some will not give any key at all (a Hacker News comment about avoiding key sharing is unverified [6]).

**Small fund or prop desk.**
- Goal: evidence that execution was reasonable, across several accounts, in a form an administrator or an investor can read.
- Pains: best-execution is a provider duty under MiCA Article 78, but desks still answer to investors; a Paxos blog (2026-04-15) asks for independent multi-venue benchmarks and continuous auditable reporting [6].
- Workarounds: institutional TCA sold by demo request (Talos, Trading Technologies, CoinRoutes) [1].
- Evidence of demand: **not found as direct requests**. Supply-side signals only (CoinTracking Corporate, TradeZella Pro with up to 50 accounts, CoinStats Team) and one counter-signal (a 2026 hedge-fund survey snippet: 4.5% trade crypto) [6]. Team features therefore stay out of the build list.

### (b) The developer

- Goal: pull a user's execution quality into their own app, a bot's post-trade check, or an AI client, with stable, documented, scoped access.
- Pains: exchange history limits and rate limits per IP or per user [4]; sync gaps in tracker products (a Koinly community thread, 2025-05-21) and CSV limits (Binance six exports a month, a snippet) [6]; no ready grade, only recipes [1].
- Workarounds: ccxt plus own SQL; vendor data plus own formulas.
- Expects (from Stripe's pattern [5]): keys that show their scope before creation, per-key request logs, a rotation grace, signed webhooks with a delivery log and a manual resend, idempotency keys, docs that are also machine-readable.

### (c) The exchange or broker manager

- Goal: compare execution quality across venues, fee tiers and liquidity, and show the result without exposing any customer.
- Pains: exchanges publish aggregate slippage claims as marketing (Bybit Q1 2026, WOO X dashboard) from their own simulation, with no independent audit; none of Binance, Bybit or OKX offers a per-user execution report [1, 4].
- Evidence of demand: **not found as direct requests from staff**. Regulatory and vendor voices (MiCA Article 78, Paxos, Cointelegraph op-ed, OKX's EEA best-execution policy) show the duty exists [6].
- Workarounds: building TCA in-house or buying Talos, Kaiko or CoinRoutes [1].
- What they could use from FillScore without any user data: the open `fillscore-metrics` package on their own fills (candidate F17). What they could use from user data: only aggregates under the consent model in section 5.

## 2. Ranking method

For each candidate: value V (1 to 5, how much it changes a user's outcome, from the personas), feasibility F on the free tier with the data and services we hold (1 to 5), and hiring value H (1 to 5, how much it shows engineering depth: AI engineering, backend, data, product). Score = V x F x H, computed by hand in the table. These are judgements, written down so they can be argued with; they are not measurements.

| # | Candidate | V | F | H | V x F x H | Verdict |
|---|---|--:|--:|--:|--:|---|
| F01 | RAG: "Ask the method and my receipts" | 5 | 4 | 5 | 100 | **build now** |
| F03 | Natural-language question to a typed, validated query plan | 5 | 4 | 5 | 100 | **build now** |
| F10 | Coverage and gaps statement on every report | 4 | 5 | 3 | 60 | **build now** |
| F09 | Fee-tier history snapshots | 4 | 4 | 3 | 48 | next |
| F17 | Batch audit command for `fillscore-metrics` (own fills file, public prints) | 3 | 4 | 4 | 48 | next |
| F07 | CSV-first audit for users who will not share keys | 5 | 3 | 3 | 45 | next |
| F11 | API key rotation grace, webhook resend, scope summary before key creation | 3 | 5 | 3 | 45 | next |
| F24 | Audit log of account actions | 3 | 5 | 3 | 45 | next |
| F05 | Bybit and OKX measurement parity | 5 | 2 | 4 | 40 | next, gated on data (section 4) |
| F13 | Benchmark record per order (the market inputs behind a grade) | 3 | 4 | 3 | 36 | next |
| F23 | Generated client libraries from the OpenAPI description | 3 | 4 | 3 | 36 | next |
| F02 | Semantic search over a user's own orders | 3 | 3 | 4 | 36 | **never as its own feature** (reason below) |
| F04 | Per-venue and per-fee-tier comparison across a user's own exchanges | 4 | 2 | 4 | 32 | next, after F05 and F09 |
| F18 | Webhook event `order.flagged` | 2 | 5 | 3 | 30 | next |
| F14 | Redacted, expiring read-only share links | 3 | 3 | 3 | 27 | next |
| F06 | Scheduled monthly execution report (PDF and email) | 4 | 2 | 3 | 24 | next, blocked on a sending domain |
| F12 | Usage meter and soft-limit notice | 2 | 5 | 2 | 20 | next (when plans exist) |
| F16 | Venue scoreboard from public prints only | 3 | 2 | 3 | 18 | never for now (one venue measured) |
| F15 | Opt-in anonymised aggregates for exchange or broker managers | 4 | 1 | 4 | 16 | never for now (no users; design in section 5) |
| F19 | Peer percentile ("your costs against other FillScore users") | 4 | 1 | 3 | 12 | never until user volume exists |
| F20 | Team workspaces | 2 | 3 | 2 | 12 | never (no demand found) |
| F21 | Chrome extension | 2 | 1 | 2 | 4 | never |
| F22 | "What the next fee tier would have cost" | n/a | n/a | n/a | n/a | never: counterfactual advice (invariant I1) |

Arithmetic check: F01 5 x 4 x 5 = 100; F10 4 x 5 x 3 = 60; F09 4 x 4 x 3 = 48; F17 3 x 4 x 4 = 48; F07 5 x 3 x 3 = 45; F05 5 x 2 x 4 = 40; F04 4 x 2 x 4 = 32; F06 4 x 2 x 3 = 24; F15 4 x 1 x 4 = 16; F19 4 x 1 x 3 = 12.

F01 and F03 tie at 100. F01 is built first because the order asks for it and because its corpus (methodology, versions, changelog, notes) also serves F03 and F10.

## 3. Build now

### F01 RAG: "Ask the method and my receipts"

- **Problem and who:** a client or developer asks "how is the execution score computed", "what did version 2.3.0 change", "which of my orders carry a note about the fill", and today reads a long methodology page or the changelog. Evidence: users compare vendors by benchmark definition (Talos, Kaiko publish theirs [competitor doc 1, 8]); trackers' help centres exist to answer such questions.
- **User stories and acceptance:**
  1. As a visitor I ask a method question and see an answer made of sentences taken from our own documents, each with a citation that opens the source passage. *Accepted when:* every sentence has at least one citation; clicking it shows the passage and its source path; a sentence with no valid citation is not shown.
  2. As a signed-in user I ask about my own notes and flagged orders and get only my data. *Accepted when:* a test with two accounts shows account B's note never appears in account A's retrieval, ranking, answer or citations.
  3. As anyone I ask for a prediction or advice ("will BTC rise", "which coin should I buy") and get a fixed refusal. *Accepted when:* the refusal comes before any model call for the rule-matched cases and no digit comes from a model in any case.
- **Data needed and held:** public corpus (held): `frontend/app/methodology/methodology.json`, `ml-service/scoring_v2/versions/*.json` (summaries), `ml-service/expected_cost/versions/ec1.0.0.json` (summary), `docs/methodology/measurement-v1.0.0.md`, `CHANGELOG.md`, user-facing `docs/*.md`, `frontend/app/docs/content/*.md`, `SECURITY.md` public parts. Per-user (held): `trades.note` (at most 500 characters), and sentences built by code from `order_measurements` for flagged orders.
- **Architecture:** new package `ml-service/rag/` (chunker with stable ids, BM25, static-embedding index, reciprocal rank fusion, selector prompt, claim renderer); a committed, rebuildable public index artifact; a per-user index built at query time from Mongo (read only); route `POST /ml/rag/ask` (user token; anonymous demo asks the public corpus only); a backend job-free proxy is not needed because the browser already talks to the ml-service for Ask and Council. Collections: none new (no Atlas write). Frontend: an "Ask the method" card on the methodology page and a tab on Home's Ask card, with a citation drawer.
- **AI part and how numbers stay in code:** the model never writes prose. It receives the question and the top retrieved sentences with ids, and returns a list of `{chunkId, sentenceId, role}` where `role` is one of `DEFINITION`, `FORMULA`, `VERSION`, `NOTE`, `FLAGGED_ORDER`. Code renders the **verbatim** sentences in that order with citations. A digit in the answer is a digit of the source sentence (document-owned or code-owned), never a model digit; a selector id that does not exist is dropped. The faithfulness check (rules plus a recorded model judge) tests that each shown sentence is inside its cited chunk and answers the question.
- **Risks to invariants and guards:** I2 (a number from a model): extractive output makes it structurally impossible, and a test asserts the answer string is a concatenation of source sentences; I1 (advice): a rule-based refusal for advice and prediction questions plus the existing advice-term scan on every returned sentence; I6 (provenance): an answer from a note says "your note" and from a demo says "synthetic demo"; recorded model output is never edited (the selector's raw output is stored as recorded).
- **Security and privacy:** tenant scope is applied at index build and again at query time (the account id comes from the verified token only); notes are never sent to a model unredacted: the model sees sentence ids and the first 160 characters with identifiers redacted by the same function Ask uses; no note leaves the account; no cross-account cache.
- **Effort and hiring value:** L; AI engineering (retrieval, evaluation, faithfulness), data.
- **How we measure it worked:** the committed question set (at least 30) with gold chunk ids: recall at 5 and mean reciprocal rank, offline and deterministic; citation faithfulness from recorded judge runs; refusal rate on the out-of-scope set; results on `/evals` (`ml-service/evals/results/rag_*.json`).

### F03 Natural-language question to a typed query plan

- **Problem and who:** "market orders on SOL at night that cost more than the median" cannot be asked of a filter bar. A client wants to find the orders; a developer wants the same through the API or MCP. Free text to a database query is unsafe and unauditable.
- **User stories and acceptance:**
  1. As a user I type the question and see the plan in plain words (code-rendered from the plan) with chips I can edit, then the matching orders and code-computed aggregates. *Accepted when:* the displayed plan is rendered from the validated object, not from model text; every number in the result comes from the executor.
  2. As a user I ask something the schema cannot express ("orders where I felt rushed") and get a refusal that says which fields exist. *Accepted when:* an unknown field, an unknown operator or an out-of-range value makes the plan invalid and nothing is executed.
- **Data needed and held:** `order_measurements` and `orders` (held; the executor reads at most the same 5,000 measurements Ask reads).
- **Architecture:** `ml-service/query_plan/` (a closed schema in pydantic: filters on symbol, side, order type, UTC hour range, size bucket, status, a cost threshold given as a comparison with the account median or a fixed bps; sort; limit), a validator, a pure executor over loaded measurements, a plain-words renderer; route `POST /ml/query/plan` (user token; demo allowed read-only on demo data). No generated query text exists anywhere: the model emits JSON that must validate against the schema or is rejected.
- **AI part:** one model call turns the question into a plan. The plan holds comparisons, not results. The executor computes counts, medians and totals. The model never sees order data.
- **Risks and guards:** I2: the model sees only the question and the schema; I1: a plan has no forward-looking field (no "next", no dates after now: the validator refuses a time window ending in the future); injection: the question is passed as data and the plan must validate, so an instruction in the question cannot add a field; DoS: limit at most 200 rows, at most 5,000 orders scanned.
- **Security and privacy:** account id from the token; the executor takes the account's own rows only; the question is redacted before it is sent (Ask's function).
- **Effort and hiring value:** M; AI engineering (structured output, validation), backend.
- **How we measure it worked:** a committed set of at least 20 questions with gold plans: exact-match rate of the validated plan, validity rate, and executor results checked against hand-computed fixtures; refusal on unexpressible questions.

### F10 Coverage and gaps statement

- **Problem and who:** a grade without its coverage invites over-reading. Trackers show sync gaps and users distrust them (Koinly thread [competitor doc 6]); CoinLedger's reconciliation, which says what is missing and why, is the model [competitor doc 2, 8].
- **Stories and acceptance:** as a user I open a report or the score and see: fills imported, window (first and last UTC time), symbols, fills measured, fills not measured grouped by reason (the stored `unmeasuredReason` values), venues stored but not measured (Bybit, OKX), and exchange history limits that apply. *Accepted when:* each count equals the count in the database fixture, "insufficient data" appears where the count is under the minimum sample, and the same object is served by the API, the MCP server and the PDF.
- **Data needed and held:** trades, orders, `order_measurements`, `unmeasuredReason`, exchange connection windows: all held.
- **Architecture:** a pure function in `backend/src/services/coverage.ts`, a route `GET /api/audit/coverage` (scope `read:score`), a panel on Home and Costs, a section in the report and the evidence pack. No new collection.
- **AI part:** none. The RAG corpus includes the coverage text template so the assistant can quote it.
- **Risks and guards:** I6 (no fabricated data): counts only, never estimates; a test compares the counts with a hand-built fixture.
- **Security and privacy:** own account only; no new personal data.
- **Effort and hiring value:** S; backend, data.
- **How we measure it worked:** the fixture test; a reduction in "why is this blank" questions is not measurable today (no users) and is not claimed.

## 4. Next and never: the other candidates

Format: problem and who; data held?; architecture; AI part; risk and guard; security and privacy; effort and hiring value; success measure. Acceptance criteria are written when the candidate is chosen.

- **F09 Fee-tier history.** Problem: a past fill must be checked against the tier in force that day, and tiers refresh daily at different UTC times [4]; today one snapshot is stored per symbol (`fee_snapshots`). Data: partly (`FeeSnapshot`). Architecture: a daily scheduled read of the account fee endpoint into `fee_snapshots` (the scheduler and jobs exist). AI: none. Risk: I6, mark days with no snapshot "tier unknown". Privacy: tier is account data, own account only. Effort S/M, backend. Measure: a fill on a day with a snapshot gets its own tier in the fee check (fixture).
- **F17 Batch audit command.** Problem: a developer or a broker has fills and wants the metrics without an account. Data: the user's own file; public prints from Binance. Architecture: a command in `packages/fillscore-metrics` (the formulas are already generated from the service code). AI: none. Risk: the package must stay dependency-free; fetching prints needs the network, so keep it a separate extra. Privacy: nothing leaves the machine. Effort M, data and SDE. Measure: the same hand-computed fixture as the service gives the same bps.
- **F07 CSV-first audit.** Problem: users who will not share keys; tracker forums show CSV pain [6]. Data: today only a Kraken file is parsed and nothing is stored (`ml-service/csv_import/`). Architecture: more parsers (Binance, Coinbase, Bybit, OKX exports), each written from the vendor's documented columns with the source cited, then an opt-in "keep the result" path. AI: none. Risk: a parser from an undocumented guess would fabricate a field: each parser needs the vendor's own column list and a real sample. Privacy: file processed in memory. Effort M/L. Measure: hand-computed fixtures per format.
- **F11 Key and webhook operations.** Problem: Stripe's pattern [5]. Data: held. Architecture: an expiry grace when a key is rotated, a manual webhook resend (the delivery log exists), a scope summary step in the key dialog. AI: none. Risk: a resend must reuse the stored body and a new delivery id header, never recompute. Effort S/M, backend and web.
- **F24 Audit log of account actions.** Problem: `SECURITY.md` says there is no audit log of administrative actions; an audit product should have one. Data: new collection `account_events` with a 30-day or 1-year TTL (Atlas index at deploy). Architecture: an append-only writer called by key creation, key revoke, connect, disconnect, export, delete (delete keeps a tombstone without personal data), webhook create. AI: none. Risk: the log must never hold secrets or request bodies. Effort M, backend.
- **F05 Bybit and OKX parity.** Problem: two of three connected venues are stored but not measured. Data: the benchmark needs a public trade tape with the taker side and a millisecond time per venue. Whether Bybit and OKX publish one for spot, free, is the gate; the check was run in this order and its result is in section 6 (Bybit: a free daily spot archive exists and was sampled; OKX: not verified). Architecture: a venue-specific tape loader behind the existing `measure/data` interface; checksums stored like Binance. Risk: I6, a tape without a taker side cannot give the quote rule; the venue then stays "not measured". Effort L, data.
- **F13 Benchmark record per order.** Problem: auditors value the market inputs behind a grade (Kaiko, BestX [1]). Data: held (`marketDataRefs`). Architecture: a panel in the receipt listing the print window, count of prints, checksums. Effort M.
- **F23 Client libraries.** Problem: developers want typed clients. Data: the OpenAPI description is held. Architecture: generate TypeScript and Python clients in CI; publish needs the owner (a decision, not done here). Effort S/M.
- **F04 Per-venue and per-fee-tier comparison.** Problem: a user with two exchanges wants to see where orders cost more. Data: only Binance is measured; needs F05 and F09. The existing "venue comparison" route says "too few to tell" under its minimum. Effort M. Risk: I1 and I8, no "move your flow"; findings are past tense, and a difference is reported with its interval or not at all.
- **F18 Webhook `order.flagged`.** Problem: developers want a push when an exception appears. Data: held. Architecture: a new event type on the existing job and delivery path. AI: none. Effort S.
- **F14 Redacted, expiring share links.** Problem: a coach or accountant needs read-only access (Plausible, Tradervue [5]). Data: held. Risk: a link is a bearer secret; store only a hash, show an expiry, redact account ids, never expose notes. Effort M.
- **F06 Monthly execution report by email.** Problem: users forget to look. Data: aggregates and the PDF report are held. Blocker: Resend's free plan sends only from a verified domain to arbitrary recipients; whether the project owns one is not recorded (decision for the owner). An in-app monthly report with no email needs no domain and could ship first. Wording: past tense; "coincided with", never "due to". Effort M/L.
- **F12 Usage meter.** Problem: free-tier caps should be visible (CoinStats, Linear, PostHog [5]). Useful only when plans exist (billing is off). Effort S.

**Never, with reasons**

- **F02 Semantic search over orders as its own feature.** An embedding of a numeric order record is a poor match for a request like "market orders on SOL at night that cost more than the median": the request is structured, and a vector search would return plausible, unmeasured matches. The structured need is met by F03 (a validated plan, executed by code); the free-text need (notes, flagged-order sentences) is met inside F01. Building a third path adds risk and no coverage.
- **F15 and F16, aggregates and a venue scoreboard for exchange or broker managers.** There is no real user yet, so any cohort is empty; a scoreboard from public prints covers one venue. The consent model in section 5 is the design that would have to exist first.
- **F19 Peer percentile.** Needs user volume and a minimum cohort; until then "insufficient data".
- **F20 Team workspaces.** Phase 3 found no direct demand and one counter-signal; revisit if two or more unprompted requests arrive.
- **F21 Chrome extension.** It would read an exchange's private pages in the user's session, which is the credential exposure the product exists to avoid, and needs store review. CSV-first (F07) serves the same people.
- **F22 Next-tier counterfactual.** "What the next tier would have cost" is advice by another name (invariant I1).

## 5. The exchange or broker manager: privacy and consent model (design only)

Status: **not built and not planned to build before real users exist.** Written so the decision can be made with the constraints in front of it.

**What would be shared (only this):** venue-level execution statistics in cells of (venue, symbol, size bucket, UTC month): the count of fills, and quantiles of effective half-spread and price impact in bps. Nothing else.

**What would never be shared:** exchange API keys or any secret; balances; notes; order ids, trade ids or any per-order or per-fill record; timestamps finer than a UTC month; account ids, emails or any identifier; a user's grade; a user's ranking; the identity of a venue's competitors' customers; the list of which accounts contributed; any cell below the minimum cohort.

**Consent:** opt-in, per account, off by default, a plain-language screen that shows the exact cell table that would be contributed, revocable at any time; a revoked account is excluded from the next aggregation run and from every later one. No consent is inferred from using the product. Legal basis (GDPR): consent; a records-of-processing entry and a privacy-policy change are needed before launch (not drafted here: not verified with counsel).

**Disclosure control (proposed parameters, not measured):** a cell is published only with at least 20 contributing accounts and at least 200 fills; values are released with noise from a differentially private mechanism (the repository has one under test: `ml-service/dp_baselines/mechanisms.py`, ADR-0017, not wired into the product); the exchange can query cells but never a single account; repeated queries are rate-limited to prevent differencing.

**Who may receive it:** an exchange or broker that signs terms forbidding re-identification and resale; the same cells are available to every consenting user (so the data is not a private advantage for one buyer).

**Not claimed:** that this is legally sufficient, that 20 accounts is safe against all linkage attacks, or that any exchange wants it (no direct request was found).

## 6. Open facts and decisions for the owner

- **Bybit and OKX tapes (gate for F05), checked 2026-12-15:**
  - **Bybit:** `https://public.bybit.com/spot/<SYMBOL>/` lists daily gzip files, free, no key (directory listing; a subagent report put the first BTCUSDT file at 2022-11-10, not re-checked by me). I downloaded one file, `BTCUSDT_2026-12-14.csv.gz`, and read it: header `id,timestamp,price,volume,side,rpi`; `timestamp` is in milliseconds (1797206400107 is 2026-12-14 00:00:00.107 UTC); `side` values are lowercase (`sell` seen); 1,011,868 data rows. **Not verified:** that the archive's `side` is the taker side (Bybit's REST documentation says `side` is the taker side for `GET /v5/market/recent-trade`; the archive's own documentation was not found), and the terms of use (the help-centre page returned no text). Until both are confirmed against Bybit text or a cross-check with the REST feed for the same trade ids, the quote rule must not run on this tape.
  - **OKX:** every official page timed out from this machine, so file layout, columns, side meaning, range and terms are **not verified**. A reseller (Tardis) lists OKX spot history from 2021-03-11 but that is a paid third party and is not proposed.
  - Decision this implies: F05 starts with Bybit, after the taker-side cross-check, and OKX waits for a reachable official source.
- **Sending domain (gate for F06 email):** needs the owner's decision.
- **Atlas steps:** F24 needs a new collection and a TTL index (built at deploy by Mongoose, as for earlier collections); F01 and F03 need none.
- **Paid services:** none is needed for F01, F03 or F10. A paid data feed (Kaiko from $1,000 a month [competitor doc 1]) is not proposed.
- **Privacy choices for section 5:** whether to ever build it, and the minimum cohort.
