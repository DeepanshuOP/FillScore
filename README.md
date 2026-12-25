# FillScore: Execution Quality Auditing

[![CI](https://github.com/DeepanshuOP/FillScore/actions/workflows/ci.yml/badge.svg)](https://github.com/DeepanshuOP/FillScore/actions/workflows/ci.yml)
[![PyPI: fillscore-metrics](https://img.shields.io/pypi/v/fillscore-metrics?label=PyPI%20fillscore-metrics)](https://pypi.org/project/fillscore-metrics/)
[![npm: fillscore-mcp](https://img.shields.io/npm/v/fillscore-mcp?label=npm%20fillscore-mcp)](https://www.npmjs.com/package/fillscore-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.11+-blue)
![Node.js](https://img.shields.io/badge/Node.js-26-blue)

**FillScore grades how well your past crypto orders were executed, against real public market data. It audits the past; it never predicts, signals or advises.**

**Live:** <https://fill-score-kappa.vercel.app> (three demo accounts, no sign-up) · [Verify a signed report](https://fill-score-kappa.vercel.app/verify) · [API reference](https://fill-score-kappa.vercel.app/docs/api) · [Quickstart](https://fill-score-kappa.vercel.app/docs/quickstart)

![The home page: one past sale among the public Binance trades of the same second, with what it cost](docs/design/v9/release/home-1440.jpg)

*One sale of a synthetic trader among the real public Binance trades of the same second, 3 January 2024: it cost 0.76 bps against the mid.*

![Home of a demo account: total cost, where it came from, cost per day, the costliest orders and both grades](docs/design/v9/release/account-1440.jpg)

*The demo account `demo-moderate`: 245 orders of January 2024 that cost $52.08. Where these images come from: [`docs/design/v9/release/README.md`](docs/design/v9/release/README.md).*

## Install the open-source parts

The measurement formulas, as a dependency-free Python package:

```bash
pip install fillscore-metrics
```

The read-only MCP server, here added to Claude Code on a public demo account (no key, nothing to clone):

```bash
claude mcp add --transport stdio fillscore \
  --env FILLSCORE_API_URL=https://fill-score-kappa.vercel.app \
  --env FILLSCORE_DEMO_USER=demo-moderate \
  -- npx -y fillscore-mcp
```

Its seven tools: `fillscore_score`, `fillscore_orders_summary`, `fillscore_exceptions`, `fillscore_order_replay`, `fillscore_rankings`,
`fillscore_venue_comparison` and `fillscore_coverage` ([what each returns](mcp-server/README.md#tools)).
Other clients, your own account and the Node version: [the MCP guide](https://fill-score-kappa.vercel.app/docs/mcp).

Both packages are published: `fillscore-metrics` 1.0.0 on PyPI and `fillscore-mcp` 0.2.0 on npm (`npm view fillscore-mcp version`, read 2026-12-25);
the git tag `v1.0.0` marks the product release. The MCP server is versioned on its own. Release steps: [`docs/RELEASE.md`](docs/RELEASE.md).
Details: [`packages/fillscore-metrics/`](packages/fillscore-metrics/), [`mcp-server/`](mcp-server/).

## Engineering highlights

Every number has its source next to it. Nothing here is a claim about production traffic or about real users: none has been scored yet.

- **Typed claims instead of sentences (the Ask answer).** The model returns claim types and ids of measured values, never a digit; code validates them and writes the sentence. On 12 fixed questions over one demo account, one model, one run each: claims accepted by every code check on **12 of 12**, against placeholder sentences used unchanged on **5 of 12** for the old path (different things counted: in the typed path code writes the words; the typed path can also be partial). Small and descriptive, not a rate; recorded under the Ask claim rules 1.0.0, since tightened to 1.1.0. Source: `ml-service/evals/ask_claims_runs/summary.json` (made by `compare_ask_paths.py`, which makes live free-tier calls and overwrites those files), caveats in [`docs/EVALUATION.md`](docs/EVALUATION.md).
- **No LLM-originated number.** Numbers come from deterministic TypeScript and Python; a number outside a placeholder is overwritten or dropped. The offline judge found **0 gated violations** across 36 recorded runs of 6 invariants each (`python ml-service/evals/run_offline.py`; [`docs/EVALUATION.md`](docs/EVALUATION.md)). The same page reports what it does not show: 18 of 18 runs miss `evidence_cited` in both arms.
- **Performance measured on one laptop, with the limit stated.** Machine: a 12th-gen Intel Core i5-1235U laptop (12 GiB, WSL2), with the load tool (autocannon), the production build and a local MongoDB on the same machine; data: a seeded synthetic account of 40,000 orders and 100,000 fills. Per-account, per-UTC-day order aggregates (the old read-time path kept as the oracle of a property test) took the **whole-history order summary from one answer in 17,140 ms to 10.6 requests/s** at 10 connections (p50 888 ms), where 50 connections had killed the process before; the month-window summary went from 1.7 to 115.4 requests/s (measured 2026-12-05). Earlier, indexes took the fills page from 2.1 to 29.9 requests/s. Still slow: the orders ledger (one answer in 18.5 s). Not a production figure. Source: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md), "Order aggregates" (machine, commands, before and after, `explain` plans).
- **Verifiable results.** Signed evidence packs (Ed25519 over a manifest of SHA-256 hashes) check offline with Node's built-in crypto only (`node scripts/verify_evidence_pack.mjs`); the live key fingerprint answered `ba11aa53c4961be4` on 2026-12-24 (see "Check it yourself").
- **Frozen scoring.** Scoring v1 is unchanged and three locked demo grades (95.885 A, 84.809 B, 60.675 C) are asserted by `backend/src/scoring/__tests__/gradeInvariance.test.ts`; a new score is a separate, versioned score beside it.
- **Tests, run on 2026-12-24 (summaries in `docs/PROGRESS.md`).** Backend vitest 1922 passed (203 files), `tsc` clean; frontend vitest 1640 passed (161 files), `tsc` clean, lint 0 errors, build ok; end-to-end 195 passed (`npm run test:e2e`); the demo with the API not answering 9 passed (`npm run test:asleep`); ml-service pytest 2322 passed (10 deselected); MCP server 26 passed; guard table 214 passed; the npm and pip audit gates ok. The audit gates also run every morning (`.github/workflows/audit-daily.yml`). The route table in `ARCHITECTURE.md` and the OpenAPI description are checked against the code by tests.
- **The demo opens while the API sleeps.** The API runs on a free plan that stops it when nobody uses it. The site keeps the API's own answers for the three demo accounts; `backend/src/demoAnswers` runs the API code over the committed demo files and fails when a stored answer differs, and `npm run test:asleep` opens every demo page with nothing behind the site.
- **A documented, tested API.** OpenAPI 3.1 at `/api/openapi.json` with 81 operations; a backend test fails if a route the app serves is missing from it or it names one that does not exist (`backend/src/openapi/openapi.test.ts`). Personal API keys carry four scopes enforced on the server, report their rate limit in `X-RateLimit-*` headers and keep a log of their last 100 requests. The quickstart programs (curl, TypeScript, Python) are the files an end-to-end test runs.

```mermaid
flowchart LR
  user([Browser]) --> web["Next.js on Vercel"]
  web -->|HTTPS| api["Express API on Render"]
  api -->|service token| ml["FastAPI ml-service on Render"]
  api --> atlas[("MongoDB Atlas")]
  ml --> atlas
  ml -->|"Council, Quick audits and Ask"| router{{"LLM router: free tiers of Groq and Gemini"}}
  ml -->|"public aggTrades and klines"| bv[/"data.binance.vision"/]
  api -->|"read-only key"| ex[/"Binance, Bybit, OKX"/]
  mcp["MCP server (stdio)"] -->|GET only| api
```

Design notes: [`docs/SYSTEM_DESIGN.md`](docs/SYSTEM_DESIGN.md) (services, data flow, measured scaling limits, what was not built) and [`docs/AI_ARCHITECTURE.md`](docs/AI_ARCHITECTURE.md) (typed claims, placeholder grounding, claim rules, the Council, evals).

## In more detail

FillScore is an independent, open-source **execution auditor** for crypto traders. It does not ask whether you were right about the market. It asks how well your orders were executed, and it answers from real public market data. You connect a **read-only** exchange key, FillScore reads your own past trades, and it measures what each order cost: the spread you paid, how far the price moved with you, what unfilled orders cost, and your fees against the rates your account qualifies for. **It audits the past. It never predicts, signals or advises.** Every number shown to a user comes from deterministic, tested code; language models may explain a finding, and they never produce a number.

Three demo accounts (synthetic trader behaviour on real January 2024 Binance prints) need no sign-up. No real user has been scored yet.

## Check it yourself

You do not have to trust FillScore to check a result.

1. **The verify page.** <https://fill-score-kappa.vercel.app/verify> checks a signed evidence pack in your browser; the file is not uploaded.
2. **The offline verifier.** `node scripts/verify_evidence_pack.mjs pack.json --key fillscore-public.pem` uses only Node's built-in crypto: no install, no network, no FillScore server. Exit 0 means the pack is consistent and was signed by the key you passed.
3. **The key fingerprint.** `curl https://fillscore-api.onrender.com/api/evidence/public-key` answered `ba11aa53c4961be4` (Ed25519) on 2026-12-24. Compare it with the fingerprint on the verify page, and get the public key from a source you trust, not from the pack.
4. **The score itself.** Each v2 score carries a version and an integrity hash that `GET /api/audit/verify` recomputes from the stored inputs.

## Architecture

The diagram is at the top of this file. Source of the layout: `ARCHITECTURE.md` and `docs/runbooks/DEPLOY.md`; the router's models and order are in `ml-service/config/llm_routes.yaml`.

## Evaluation

The full evaluation of the Agent Council and of the Ask answer (invariants, claim rules, placeholder compliance, typed claims against placeholder
sentences, with every caveat) moved to [`docs/EVALUATION.md`](docs/EVALUATION.md) on 2026-12-04. It is small and descriptive: three synthetic demo
traders, one account and one model for the Ask comparison, and it is not evidence that one arm of the Council is better.

Source files: `ml-service/evals/ablation_results_v3.md`, `ml-service/evals/ablation_notes_v3.md`. The test counts of the last full run are in
the "Tests" line above.

## Three pillars

1. **Measured.** Transaction-cost analysis (the methods used in regulated markets), on public data: Binance publishes every trade with its aggressor side, so the spread is *measured* from real prints, not inferred. Effective and realized spread, price impact, order-level implementation shortfall (including orders that never filled), real fee rates. Each number carries lineage: the public data files and their SHA-256. Method: [`docs/methodology/`](docs/methodology/) and the `/methodology` page, both generated from the code.
2. **Explained.** Plain-language findings whose numbers are true by construction: the model writes placeholders, code inserts the values, a claim check removes causal language, and a deterministic counterfactual replay verifies proposed findings. Ask a question about your own executions ("Ask your execution"): the answer comes from deterministic tools only.
3. **Verifiable.** Versioned scores with integrity hashes, and **signed evidence packs** (an Ed25519 signature over a manifest of every file with its SHA-256). See "Check it yourself" above.

## What it does today

- **Connect** Binance, Bybit or OKX with a read-only key. Each key is checked against the exchange and refused if it can trade or withdraw (fail closed). Keys are stored AES-256-GCM encrypted and never returned or logged.
- **Two scores, labelled.** The *earlier v1 grade* is the original rule-based score (frozen; published grades never change). The *measured score* (v2) is execution cost, fees and unfilled orders, equal weights, scored against data-derived anchors; timing is reported but not scored; a minimum of 20 fills and a bootstrap interval. Measurement is built for Binance; Bybit and OKX fills are synced, but their orders are not measured yet.
- **Cost against expectation.** For market orders: what they cost against the modelled cost of a taker event of the same size in the hour before the order (square-root impact model, fitted on January 2024, with a bootstrap interval over the orders), or "insufficient data". Real accounts read the hour from Binance's public 1-minute klines.
- **Explain and act.** Flagged orders: the orders that met a stated rule, filtered by rule, with review states; answers to a question about past orders, with the receipt of each order they name; a replay of one order with each figure linked to its stored source; rankings that say "too few to tell"; a matched comparison of your own fills across venues; PDF report and CSV export.
- **AI review, Quick or Deep.** One model call (default) or the nine-call Agent Council (opt-in, budgeted), both behind the same grounding, claim check and verification. **They read one symbol (BTCUSDT on the AI review page), not the whole account**, and the page says so with the server's fill counts ("BTCUSDT only: 344 of the account's 607 fills" for `demo-moderate`).
- **Check an exchange export.** Choose a Kraken Trades CSV, or map the columns of another broker's file (the only way a Coinbase file is read), and each fill is compared with the public price at its second. Nothing is stored. The Kraken reading is built from Kraken's documentation and is **not yet checked against a real file**.
- **Fresh data.** A scheduled re-sync of accounts older than 24 hours (only while the free instance is awake) and a "data last synced" line that says what stale data means.
- **For AI clients.** A read-only [MCP server](mcp-server/) with personal API keys (read-only, hashed, expiring, revocable), and an interactive scorecard that MCP-Apps clients show inside the conversation.
- **Open-source library.** [`fillscore-metrics`](packages/fillscore-metrics/): the measurement formulas as a dependency-free Python package, generated from the service's own code so it cannot drift.
- **Demo accounts.** Three Binance demos (`demo-disciplined` "Limit orders, daytime", `demo-moderate` "Mixed orders, mixed hours", `demo-aggressive` "Market orders, night"). Their trading behaviour is **synthetic**; every fill price comes from real public prints of January 2024. They are read-only.

## What it does not do, stated plainly

- **No real user has been scored yet.** The first real-account validation is a one-command harness (`ml-service/scripts/validate_real_account.py`) that waits for real trades.
- **The Kraken file reading and the CCXT comparison have not met a real file or a live account** (see `docs/PROGRESS.md`).
- **Perpetual funding costs, an EVM DEX wallet audit and cryptographic proof of where trades came from are not built.** The reasons (a read-only-key rule, an unvalidated detector, an unfinished protocol) are in [`docs/research/ZKTLS_FEASIBILITY.md`](docs/research/ZKTLS_FEASIBILITY.md) and `docs/milestones/M6.md`, `M7.md`.
- **Correlation, never causation.** "The price moved with your trade" is what the data shows; it does not say your trade moved it.
- The cost-vs-expected model is fitted on one month (January 2024) and says so. The live demo accounts were stored before it existed, so the live site shows no expected cost for them (read 2026-12-24).
- **The measured score does not tell the three demo traders apart.** All three have an A, from 93.4 to 94.3 of 100 (`ml-service/demo_v2/out/grades_v2.json`); the score was not tuned to separate them (ADR-0014).
- The Council's ablation (single call against nine calls) is small and on synthetic users; its re-recording is parked. Do not read a result into the tables above.

## Tech stack

| Layer | Technology | Port |
| :--- | :--- | :--- |
| Frontend | Next.js 16, React 19, TypeScript | 3000 |
| Backend | Node.js 26 (pinned in `.nvmrc`), Express, Mongoose, MongoDB Atlas | 3001 |
| ML service | Python 3.11, FastAPI, numpy | 8000 |
| MCP server | Node.js 22 or later, MCP SDK | stdio |

## Quick start

**Prerequisites:** Node.js 26 (the version in `.nvmrc`), Python 3.11+, a MongoDB Atlas free-tier database. A Groq key (free) is needed only for the Council and Ask features.

```bash
git clone https://github.com/DeepanshuOP/FillScore.git
cd FillScore
# copy the .env.example files (backend/, ml-service/) to .env and fill them in; the values never go on a command line
scripts/dev.sh        # starts the frontend, backend and ml-service; logs in .work/logs/
```

The demo accounts need data in the database, which the project owner seeds deliberately (the seed scripts are guarded and must not be run
against data you care about; see [CONTRIBUTING.md](CONTRIBUTING.md)). The checks, with the exact commands that CI runs, are in
[CONTRIBUTING.md](CONTRIBUTING.md). A small, polite load test is in [`scripts/k6_smoke.js`](scripts/k6_smoke.js) (local targets only).

## Repo structure

```text
FillScore/
├── backend/                  # Express API: accounts, keys, sync, audit routes, evidence packs, API keys
├── frontend/                 # Next.js: marketing site (/, /demo, /how-it-works, /docs, /verify, /methodology) and the app under /app
├── ml-service/               # FastAPI: measurement (measure/), scoring_v2/, expected_cost/, agents/ (Council, Ask),
│                             #   csv_import/, dp_baselines/, whale/ (older study)
├── mcp-server/               # read-only MCP server and the scorecard MCP App
├── packages/fillscore-metrics/  # the open-source formulas
├── shared/                   # the field registry
└── docs/                     # roadmap, milestones, methodology, research record, decisions (ADRs)
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): how the services fit together, the API surface (test-enforced), the data model, what is not built
- [SECURITY.md](SECURITY.md): threat model, known limits, how to report a vulnerability
- [CONTRIBUTING.md](CONTRIBUTING.md): the product rules and how to run the checks
- [docs/DEPLOY.md](docs/DEPLOY.md): Render (backend and ml-service) and Vercel (frontend)
- [docs/ROADMAP.md](docs/ROADMAP.md), [docs/milestones/](docs/milestones/): the roadmap and one report per milestone
- [docs/research/](docs/research/): the research record: findings, experiments, decisions, the 2026-11 audit, market research

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

FillScore audits historical execution quality. It does not provide trading signals, investment advice, or predictions of future prices. The demo accounts are synthetic trader behaviour evaluated against real Binance public prints (January 2024).
