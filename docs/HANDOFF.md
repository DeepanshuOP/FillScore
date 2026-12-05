# FillScore — Handoff

Short current-state file. A new session reads `docs/agent/MASTER_BRIEF.md`, then `docs/PROGRESS.md`, then this file. **Overwrite "Now" and "Next" at the end of every milestone.** Older history lives in `docs/research/LOG.md`, the ADRs and `docs/milestones/`. Keep this file under about 60 lines.

## What FillScore is
An open-source, independent execution auditor for crypto traders. It **grades past execution** against real public market data and never predicts, signals or advises. LLMs may label, argue and explain, but never originate a number.

## Where things are
- **Live:** frontend `fill-score-kappa.vercel.app` (Vercel); API `fillscore-api` and ML `fillscore-ml` (Render, Frankfurt, auto-deploy after CI passes); MongoDB Atlas database `fillscore`.
- **Code map:** `ARCHITECTURE.md`. **Agent rules:** `CLAUDE.md`. **Roadmap:** `docs/ROADMAP.md` (the only one).
- **Research record:** `docs/research/` (LOG, EXPERIMENTS, decisions, RELATED_WORK, AUDIT_2026-11, MARKET_2026-11).
- **Design and plan for the current work:** `docs/superpowers/specs/2026-11-07-measurement-v2-design.md` and `docs/superpowers/plans/`.

## How work happens
- The work follows the milestones in `docs/agent/MASTER_BRIEF.md`. Progress and the next action are in `docs/PROGRESS.md`.
- The agent commits locally at the end of each milestone, with all suites green. Deepanshu pushes.
- The agent asks Deepanshu before any Atlas write, `--apply`, push, history rewrite, paid service, new credential, or change to the guard hook or settings. Requests are listed in `docs/PROGRESS.md` under "Waiting for Deepanshu".

## Now
- **Order of 2026-12-05: done, ready for Deepanshu's review (local commits `d390a8b`..`c2efdd9`, not pushed).** A: per-day order aggregates behind the summary and cost-by-day reads (legacy path kept as fallback and oracle; numbers in `docs/PERFORMANCE.md`). B: OpenTelemetry in all three tiers, off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set, redacted; **the two Jaeger screenshots are BLOCKED** (no Docker, binary run denied). C: Mongo job queue (`backend/src/jobs/`) for sync and AI review with leases, retries, SSE; signed webhooks (`backend/src/webhooks/`, Settings > Webhooks, `/docs/webhooks`). D: public `/evals` from committed `ml-service/evals/results/*.json` (`python -m evals.export_results --check`) and `python -m evals.check_versions` in CI. Waiting for Deepanshu: `npm run aggregates:rebuild -- --i-understand` against Atlas in his own shell; new indexes build at deploy (`order_aggregates`, `order_aggregate_meta`, `order_aggregate_dirty`, `jobs` with its partial unique index, `webhook_endpoints`, `webhook_deliveries`); two old test strings listed in `.gitleaksignore`; push. Details and the final check summaries: `docs/PROGRESS.md` top entry.
- **Order of 2026-12-03 (fifth): complete, ready for Deepanshu's review, local commits only, nothing pushed.** Phase A: release QA at 1440 and 390 (16 images in `docs/design/v5/built/release/`, defects fixed, lint 26). Phase B: seeded 40k-order / 100k-fill lab, benchmarks, indexes, cursor pages, windowed reads: `docs/PERFORMANCE.md` (one laptop; the whole-history summary limit is stated and not fixed). Phase C: OpenAPI 3.1 at `/api/openapi.json` and `/docs/api`, scoped API keys with `X-RateLimit-*` and a 100-request log, `/docs/quickstart`, release prep (`docs/RELEASE.md`, `CHANGELOG.md`, `scripts/release_check.sh`; nothing published). Phase D: README top, `docs/EVALUATION.md`, `docs/SYSTEM_DESIGN.md`, `docs/AI_ARCHITECTURE.md`. Waiting for Deepanshu: Atlas index build at next deploy, PyPI/npm publish and the v1.0.0 tag, push. Details and final check summaries: `docs/PROGRESS.md`.
- **Server features 1 (second order of 2026-12-03, steps 1-6): built, ready for Deepanshu's review, local commits only, nothing pushed.** Server windowing (`from`/`to`, `compare=previous`), the period picker (Home, Costs, Orders, Fills; the period in the address and carried by the sidebar to those four pages), Cost per day on Costs, and "Against public trades" on Fills (rule `fill-vs-public/1`; demo coverage 503 of 607, 606 of 721, 300 of 385, served as a lower bound). Details, the reviewer's findings and what was kept are in `docs/PROGRESS.md` (Step 6). Open and his: the push; WebKit was not run (needs system libraries and sudo); `pip-audit` is not installed here so the pip gate was not run locally.
- **Production polish of 2026-12-03 (steps 1-6): complete, ready for Deepanshu's review, local commits only, nothing pushed.** Loading is no longer shown as a measurement (Fills, AI review and every app page have first-paint tests); the demo AI review states in code that its Benchmark is not available and keeps recorded model text behind a control; a signed-out visitor's refresh answers 204 (console clean on 32 pages); the server-side demo fetch is cached per user and commit; the frontend advisories and the backend `ws` advisory are fixed without `--force`; seven of nine Dependabot PRs are applied one commit each. **Blocked and left open:** #25 TypeScript 7 (breaks ts-node, which `npm run dev` and every backend script use) and #31 react-table 9 (removes the API the Orders table uses). Details, commits and check summaries: `docs/PROGRESS.md`. The auth route change (204 instead of 401 without a cookie) is the one behaviour change for you to look at.
- **Design v5, second order of 2026-11-26: complete, ready for Deepanshu's review.** Landing (headline plus the demo receipt printing once per visit), receipt as a side sheet with the chart beside it, Fills and Check to the template, Home's Ask card, AI review of a demo opens on its recorded run, his three decisions built (legal line, no signed zero, glosses and "Fills (UTC)"), and Binance's 418/429 pause stored in `binance_pauses`. All suites green (e2e 85, ml-service 1909, backend 1156, frontend 964, mcp 26, guard 214). Open: LCP targets still missed; the push. Details: `docs/PROGRESS.md`. Earlier note follows.
- **Design v5 (2026-11-26, first order): finished.** The 2026-11-26 order closed step 8 (keyboard, break-ui, reduced-motion passes; one reviewer pass and its fixes; 16 images in `docs/design/v5/built/`), corrected the charts, renamed "Agent Council" to "AI review" in the legal pages, and worked on LCP (fonts: 400/500 Cabinet removed, Geist cut to Latin). All suites green (full e2e 83, ml-service 1909, backend 1145, frontend 917, mcp 26, guard 214). **LCP still misses its targets** (2.87 / 2.87 / 3.17 / 4.10 s against 2.5 / 2.5 / 3.0 / 3.0). Open decisions for Deepanshu are under "Waiting for Deepanshu (new, 2026-11-26)" in `docs/PROGRESS.md`. Nothing is pushed.
- **Two scores.** v1 (rule-based, frozen, locked demo grades) and v2 (measured, M1). v2 measures each Binance fill against real public prints (`ml-service/measure/`), measures order shortfall and the account's real fee rates, and scores under the committed version `ml-service/scoring_v2/versions/v2.3.0.json` (the v2.2.0 calibration unchanged: spread on taker events and 90 days from v2.1.0, ADR-0012; hour cost floors, ADR-0013; the shortfall decomposition, ADR-0014; v2.0.0 to v2.2.0 stay reproducible), with an integrity hash and a verify route. Report: `docs/milestones/M1.md`.
- **Measurement in production:** `ML_SERVICE_URL` and `ML_SERVICE_TOKEN_SECRET` are set (Deepanshu, 2026-11-13); `main` was pushed through the M2 build and the smoke test passed.
- **Demo data:** the three Binance demos in Atlas were replaced on 2026-11-14 by Deepanshu's `--apply` with the rebuilt data (real January 2024 prints; trades 721/607/385, orders 311/245/144; `ml-service/demo_v2/out/`). They are graded under **v2.3.0** (implementation-shortfall decomposition, ADR-0014: execution cost, fees, unfilled orders, equal weights; timing is information only): aggressive 94.35 A, moderate 93.41 A, disciplined 93.68 A (v2.2.0: 90.28, 90.48, 90.06; v1 locked: C, B, A). The score does not separate the three synthetic profiles. The dashboard for rebuilt demos says "not computed for this data" for v1-only views, takes its header figures from the current fills and orders, and leads the v2 panel with the dollar cost breakdown. demo-bybit, demo-okx and demo-multi were removed on 2026-11-13 (Atlas data kept; demo-bybit returns in M6).
- **Demo Council:** all three demos were re-recorded on 2026-11-19 (evening UTC) on prompt 1.7.0 under claim rules 1.3.0 and the fixed placeholder renderer (3 live runs, each accepted, 9 of 9 calls; LOG §AB). Before that: claim rules 1.1.0 (demo-aggressive re-recorded 2026-11-17). A demo run is served only when its packet hashes equal the current demo data's (trades now load in `executedAt`, `_id` order, so the hashes are stable) and its text states no cause.
- **Quick and Deep (M3 §3-§4):** the dashboard's Council panel offers Quick (one model call, default) and Deep (the 9-call Council, opt-in). Budget units: Deep 9, Quick 1. The API default without a `mode` is Deep. `GET /ml/agents/council/budget` reports what is left.
- **Cost vs expected (M3 §2):** `ml-service/expected_cost/` (square-root model, calibration `versions/ec1.0.0.json`, ADR-0015). Shown beside the v2 letter for the demos (stored beside the grade). Since 2026-11-18 real accounts get it too: the measurement job reads the hour before each MARKET order from Binance public 1-minute klines (`measure/data/klines.py`, LOG §U); with fewer than 20 usable market orders it says "insufficient data".
- **Golden set v3 is recorded (2026-11-19).** The 18 ablation recordings are committed exactly as recorded (none re-rolled); `golden/v3/MANIFEST.json` says `recorded: true` and names the three runs that state a cause. Claim rules are **1.2.0** (causal phrasings and number-free judgements); the demo Council runs of `demo-aggressive` and `demo-disciplined` fail them and are not served until re-recorded (PROGRESS items 25 and 26).
- **The design lab** (`/design-lab`, 404 in production): tokens for directions A (light) and B (dark), the component set, `app/lib/motion.ts`, the hero prototype. Read `docs/design/lab/README.md`; the screenshots are in that folder.
- **No real user trade has been scored yet.** `ml-service/scripts/validate_real_account.py --account <id>` is the one-command check for the first real trades.
- **Milestone state:** see `docs/PROGRESS.md`.

## Next
**2026-11-24 (design v5 build): Design v5 built in part: ready for Deepanshu's review (local commits, not pushed).** New app shell, Geist,
Light / Dark / System, routes `/app/costs|flagged|compare|review|reports` with one-hop 308s, Costs, Home, Orders with a receipt chart, Comparisons,
Flagged orders, AI review, Fills (one page), landing hero fix. Full e2e 66 passed, 0 failed, 9 skipped. NOT done: bundle budgets (missed, table in
`docs/milestones/M8.md`), Lighthouse, audit5 after-numbers, WebKit, built images, dead v4 code removal, Reports and Settings restyle, nine e2e specs
rewritten (fixme), 4 ml-service tests that fail only in the full run. Older text follows.

**2026-11-24 (design v5 order): Design v5 proposal ready: Deepanshu chooses (`docs/design/v5/`; local commits, not pushed).** Step 0
moved Binance public market data (klines, exchangeInfo, aggTrades, the reachability probe) to data-api.binance.vision with its own
governor; signed calls stay on api.binance.com; our traffic cannot explain the 418 (Render's outbound IPs are shared per region; LOG §AN).
Audit (200 states), references, features (top 8), not-computed policy, proposal (D1-D13), prototype `/design-lab/v5` (404 in production),
review, before/after numbers: `docs/design/v5/README.md`. Needs from Deepanshu: the choices, the push. Older text follows.

**2026-11-23 (latest, seventh order): IA v4 polish and typed claims for Ask: ready for Deepanshu's review (local commits, not pushed).** Part A: fee lines read
"Fees (published rate)", Fills hides columns that are not computed and says why, provenance prints once, header buttons have text from 1024 px and the theme control shows
the theme, "Try the sample file" on `/app/check` (3 an hour per IP, 200 a day), the three dependency bumps as local commits (PRs #11 to #13 stay open for you to close).
Part B: Ask answers with typed claims (ADR-0018 accepted for Ask only; claim rules 1.1.0; 56 of 60 live calls). Report: `docs/milestones/M8.md` "IA v4 polish", `docs/research/LOG.md`
§AM, README Evaluation. Needs from Deepanshu: the push, closing the three Dependabot PRs, and the decision on re-cutting the sample file before about September 2028. Older text follows.

**2026-11-23 (sixth order): IA v4 built: ready for Deepanshu's review (local commits, not pushed).** A marketing site (top bar, `/demo`,
`/how-it-works`, `/docs`) and an app under `/app/*` (sidebar of nine nouns, page header with provenance, Home = "Ask FillScore", Fills tabs,
308 redirects for every old address). Pages: `ARCHITECTURE.md` section 4. Report: `docs/milestones/M8.md` "IA v4 built"; images
`docs/design/IA-v4/built/`; notes `docs/research/LOG.md` section AL. Needs from Deepanshu: the push, and a decision on the older open item (the
published-rate fee line sits only in the receipt's NOTES fold). No setting outside the repo changes. Older text follows.

**2026-11-22 (fourth order): Run 4 ready for Deepanshu's review (local commits, not pushed).** Placeholder-compliance table in the README and
ADR-0018 (proposal); the Council's benchmark line is computed from the packet (demos read "insufficient data": their trades carry no `vwap5m`);
the Council stream resumes after a dropped connection (single instance); exchange egress guard, one Binance weight governor, racing
duplicate inserts counted; public prints on the demo receipt (681 windows, 1.69 MB). Report: `docs/research/LOG.md` §AI, details in
`docs/PROGRESS.md`. Older text follows.

**2026-11-22 (latest, third order): Council scope fixed and launch kit ready for Deepanshu's review (local commits, not pushed).** The Council
audits one symbol and says so ("BTCUSDT only: 344 of the account's 607 fills", served counts); a one-symbol packet carries no concentration
(metrics 1.4.0, prompt 1.8.0, claim rules 1.4.0); the three demo runs were re-recorded (4 of 5 live runs). Golden set `v4` (packets only,
not recorded) owns those runs; suites green and committed per step. Open: the benchmark label (BLOCKED) and the push. Launch kit: `README.md` top, `docs/runbooks/MCP_CLIENT.md`, `docs/launch/RESUME.md`, `docs/product/PRD.md`.
Report: `docs/research/LOG.md` §AH. Older text follows.

**2026-11-21: Design v3 fixes ready for Deepanshu's review.** Design v3 was pushed; A1-A10 and B1-B3 are
committed locally (B3 not built: no readable prints without new storage; A2 kept: the display matches the locked grade).
New: `GET /api/audit/orders-ledger`, `counts` and `byType` on `/orders-summary`, the Council `cited_values` event.
Report: `docs/milestones/M8.md` ("Design v3 fixes, 2026-11-21"); status: `docs/PROGRESS.md`. Older text follows.

**2026-11-20: Design v3 ready for Deepanshu's review (`docs/design/v3/`).** Direction 1 "Tape & Receipt" is
built into every production screen with the four fixes (local commits, not pushed; design v2 stays live until the push).
Rules: `DESIGN.md`; report: `docs/milestones/M8.md` (design v3 section); status: `docs/PROGRESS.md`. Older text follows.

**2026-11-20 (latest): Design v3 proposal ready: Deepanshu picks a direction.** Two working prototypes in the dev-only lab (`/design-lab/v3`): direction 1 "Tape & Receipt" (paper, ink, fill-orange pen; recommended) and direction 2 "Grid & Highlighter" (twelve-column sheet on warm black, lime highlighter). Images and the case: `docs/design/v3-proposal/README.md`; research: `docs/design/REFERENCES.md`. Production screens unchanged; design v2 stays live. After the choice: convert production screens and rewrite DESIGN.md from the built direction.

**Older: 2026-11-20: M8 2b part 1 ready for Deepanshu's review (screenshots in `docs/design/2b-1/`); part 2 next: landing with hero, trades, analytics, methodology, verify, check, share** (PROGRESS, "Orders of 2026-11-20"; direction A and IBM Plex Sans are chosen and in production; the dashboard, settings, shell and account pages are rebuilt; the three demo Council runs were re-recorded under rules 1.3.0). The older line that follows is superseded: ~~M8 lab ready: Deepanshu picks A or B and the fonts~~ (`docs/design/lab/README.md`; PROGRESS "Orders of 2026-11-19, second batch"). Also waiting: items 25 to 28 (renderer fix for `evidence_cited`, demo re-record, the recorded demo-moderate flag label, the GSAP licence read) and the push. Older text follows.

**2026-11-19 update: M8 proposal ready for Deepanshu** (`docs/design/M8_PROPOSAL.md`; the orders of 2026-11-19, items 1-11, are recorded in `docs/PROGRESS.md`; Node is 26 now; stored exchange keys are version 2 envelopes; CI has an audit gate; the ablation runs 4-6 are verified but not flipped, waiting item 23). Older text follows.

**M8: stop for Deepanshu** (design and UI is collaborative; not started). M0 to M7 and M9 are done; the final report is `docs/FINAL_REPORT.md`. Done since the last push (local commits, not pushed): cost vs expected for real accounts, the `/verify` page, personal API keys, the broker-file check, scheduled re-sync and stale-data line, CCXT shadow mode, the metrics package, the MCP App, a DP mechanism, Stripe (off), the security review fixes, launch drafts. Waiting for Deepanshu: item 10 (both ablation days; then `golden/v3` flip and the first `evidence_cited` numbers), 16 (funding costs), 17 (live CCXT run), 19 (EVM DEX audit), 20 to 22 (secret lengths, Node runtime, pre-launch steps), and the push. Do not touch `ml-service/evals/recordings/` or `golden/v3` until he reports both days done.

## Known issues
- The bar-based spread estimators (Corwin–Schultz, Abdi–Ranaldo) read volatility, not spread, on liquid pairs. Measurement v2 replaces them with aggressor-side prints (ADR-0008).
- The eval measure `evidence_cited` fails on every recorded run (0 of 18 on golden v3; the renderer was fixed on 2026-11-20 and the recordings stay as recorded, so runs made after the fix are the first that can pass). The cause was in the measure: the required key `alpha.median_opportunity_bps_unfilled` cannot be rendered by `agents/render.py` (it formats only a `_bps` suffix), so no run could state it (LOG §Z; PROGRESS item 25).
- Git history contains old, rotated credentials (public repository). Decision 2026-11-12: no purge; the CI job `secrets` (gitleaks) fails on any new finding (R6-G13 closed).
