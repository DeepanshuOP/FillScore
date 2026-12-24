# Architecture

FillScore grades **past** crypto execution quality against real market microstructure. It does not
predict, signal, or advise. Every number shown to a user comes from deterministic code; language
models only label, argue, and explain (the Grounding Contract).

This file describes what is in the code today. The route tables are checked against the running app
by `backend/src/__tests__/architectureDocs.test.ts`, so a route cannot be added or removed without
this file changing. Regenerate the backend table with `npm run docs:routes` in `backend/`.

## 1. Shape of the system

```text
 Browser ──► Next.js frontend (:3000, Vercel)
              │   REST + cookies                       SSE (council stream)
              ▼                                              ▼
        Express API (:3001) ───── MongoDB Atlas ◄───── FastAPI ml-service (:8000)
              │                    (db: fillscore)            │
              ├─► Binance / Bybit / OKX (read-only keys)      ├─► Groq / Gemini free tiers (llm_routes.yaml)
              │    └─ after each sync: POST /internal/measure  └─► Binance public data: REST aggTrades and 1m klines
              │       and /internal/score-v2 (service token)        (no key); data.binance.vision daily files (offline)
              └─► Binance public klines (arrival price, VWAP, spread proxy; v1 enrichment)

 AI client ──► mcp-server (stdio) ──► Express API (personal read-only API key; GET only, by scope)
```

| Tier | Stack | Responsibility |
|---|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind 4, Recharts | UI, auth state, SSE client for the Council, browser-side check of evidence packs |
| Backend | Node 26, Express 4, Mongoose 8, zod, PDFKit | Auth, exchange sync (button and schedule), v1 scoring, audit and explain routes, evidence packs, API keys, exports |
| ml-service | Python 3.11, FastAPI, numpy, LangGraph, PyMongo | Measurement v2, Scoring v2, expected cost, Agent Council and Ask, broker-file check, evaluation harness |
| mcp-server | Node 26, MCP SDK | A read-only MCP server and the scorecard MCP App |
| packages/fillscore-metrics | Python, no dependencies | The measurement formulas, generated from the service code |

Identity is always taken from the JWT (`resolveAccount`) or a personal API key, never from a request parameter.
The only parameter that selects an account is `userId=demo-*`, and only the three known demo slugs are
accepted (`demo-disciplined`, `demo-moderate`, `demo-aggressive`).

## 2. Backend (`backend/src`)

| Path | Purpose |
|---|---|
| `app.ts` | `createApp()` builds the Express app (used by `index.ts` and by tests) |
| `index.ts` | Loads env, connects to Mongo, listens |
| `config/` | `env.ts` fail-fast env validation, `ingestion.ts` (symbols, window), `versions.ts` (`SCORING_VERSION`), `passport.ts` |
| `middleware/` | `security.ts` (helmet, CORS, rate limiters), `csrf.ts` (Origin check), `requireAuth.ts`, `resolveAccount.ts` (incl. `resolveDownloadAccount`), `errorHandler.ts` |
| `routes/` | `auth`, `audit`, `onboarding`, `attribution`, `preflight`, `health`, `connect` (retired, answers 410) |
| `services/` | Exchange clients (`BinanceClient`, `BybitClient`, `OKXClient`), `keyValidation` (read-only checks), `exchangeEgress` (outbound host allow-list, https only, no redirects), `binanceGovernor` (request-weight budgets with 429 pause and 418 ban: `binanceGovernor` for the signed calls to api.binance.com, `binanceDataGovernor` for public market data on data-api.binance.vision: klines, exchangeInfo, the reachability probe), `TradeIngestionService` (a duplicate-key answer from a racing insert is counted as "already stored"), `SyncService`, `SyncJobService` (lock, status, freshness), `syncPipeline` (the steps of one background sync, shared by the button and the schedule), `resyncScheduler` (stale accounts, at most 3 a tick), `measureTrigger` (calls the ml-service after a sync), `MarketDataService`, `ReportService` (PDF), `evidencePack` and `signingKey` (Ed25519 packs), `apiKeys` and `reauth` (personal API keys), `orderSummary`, `exceptionQueue`, `orderReplay`, `rankWithNoise`, `venueComparison` (M4 explain routes), `ccxtShadow` (pure comparison with CCXT, offline), `authService`, `oauthService`, `oauthCodeService`, `emailVerificationService`, `passwordResetService`, `emailService` |
| `scoring/` | `engine.ts` (per-trade score), `audit.ts` (account summary), `attribution.ts` (cost decomposition), `history.ts` (snapshots), `coach.ts` |
| `validation/` | zod schemas and `parseOrReject` |
| `utils/` | `encryption.ts` (AES-256-GCM), `jwt.ts`, `downloadToken.ts`, `password.ts`, `cookieConfig.ts`, `listRoutes.ts` |
| `scripts/` | Seeding, backfills, probes. Several are destructive; read before running |

### Scoring

Two scores, labelled in the UI. **v2 (measured)** is computed by the ml-service from stored measurements (section 3) under a committed
version file (`ml-service/scoring_v2/versions/v2.3.0.json`): execution cost, fees and unfilled orders, equal weights; timing is reported
and not scored; at least 20 fills; a bootstrap band; an integrity hash that `GET /api/audit/verify` recomputes. The backend only stores
and serves it (`scores_v2`, `GET /api/audit/v2`), with the cost-vs-expected figure beside it (not part of the grade or its hash).
**v1 (rule-based)** is below; it is frozen and its published demo grades never change.

Four components, weights fixed in `scoring/engine.ts`: slippage 35%, fees 25%, timing 25%, spread 15%.
Grade bands: A ≥ 90, B ≥ 75, C ≥ 60, D ≥ 40, F below. Account summaries sort trades by id before
aggregating so results are deterministic. `POST /api/audit/run` is the only writer of the canonical
`Audit` document (one per account, enforced by a unique index) and appends one immutable
`AuditHistory` row per run.

### Authentication and session handling

- Access token: JWT, 15 minutes. Refresh token: JWT in an HTTP-only cookie, 7 days, stored only as a
  SHA-256 hash, rotated on every use with family revocation on reuse.
- `/api/auth/refresh`, `/logout` and `/oauth/exchange` require a trusted `Origin` (or `Referer`).
- OAuth (Google, GitHub) never puts a token in a URL: the callback redirects with a 30 second,
  single-use code that the frontend exchanges for an access token.
- Email/password sign-ups receive a verification link. When a provider later claims the same
  address, an unverified password is discarded and its sessions are revoked.
- **Personal API keys** (ADR-0016) for the MCP server: `fsk_` + 8 hex + 43 base64url characters, shown once, stored as SHA-256 with a
  visible prefix, read-only (GET and HEAD only), 90 days by default, revocable, 5 active per user, 60 requests a minute per key.
  Since 2026-12-04 a key carries scopes (`read:orders`, `read:fills`, `read:score`, `read:reports`) enforced by `scopeForPath` in `services/apiKeys.ts`
  (the same table as the OpenAPI description, compared by a test); a key with no scopes stays a "tools key" limited to the six MCP routes. Every
  answer to a request made with a known key carries `X-RateLimit-Limit`, `-Remaining` and `-Reset`, and the key keeps its last 100 requests
  (`GET /api/keys/:id/requests`).
  Creating one asks for the password again. A key never reaches the routes that read a login token (`requireAuth`), so it cannot create,
  list or revoke keys, export the account or touch exchange connections. A password reset revokes the user's keys.
- Browsers cannot send `Authorization` on `window.open`, so PDF and CSV downloads use a one-minute
  link token (`POST /api/audit/download-token`) signed with a key derived from, but not equal to,
  the access secret.

### Rate limits

| Limiter | Window | Max | Applies to |
|---|---|---|---|
| global | 15 min | 600 | everything |
| `auditReadLimiter` | 15 min | 300 | all of `/api/audit/*` |
| `auditRunLimiter` | 15 min | 10 | `POST /api/audit/run` |
| `shareLimiter` | 60 min | 100 | `GET /api/audit/share/:userId`, `PATCH /api/audit/trades/:tradeId/note` |
| `authLimiter` | 15 min | 15 | sign-in, sign-up, reset, verify, exchange |
| `connectLimiter` | 15 min | 5 | `POST /api/onboarding/connect` |
| `availabilityLimiter` | 15 min | 20 | `/api/preflight` |
| sample file, per IP | 60 min | 3 | `POST /api/check/sample` (no login; the committed sample file through the ml-service check; a failed check is not counted) |
| sample file, overall | 24 h | 200 | the same route, one count for everyone, run after the per-IP limit |

All are per IP and held in memory, so they are per instance. See the gaps below.

### API surface

Generated from the app (`npm run docs:routes`).

| Method | Path |
|---|---|
| DELETE | `/api/account/` |
| GET | `/api/account/export` |
| GET | `/api/account/onboarding` |
| GET | `/api/account/usage` |
| GET | `/api/account/status` |
| GET | `/api/keys/` |
| POST | `/api/keys/` |
| DELETE | `/api/keys/:id` |
| GET | `/api/keys/:id/requests` |
| GET | `/api/views/` |
| POST | `/api/views/` |
| DELETE | `/api/views/:id` |
| POST | `/api/billing/checkout` |
| POST | `/api/billing/webhook` |
| GET | `/api/attribution/` |
| GET | `/api/audit/` |
| GET | `/api/audit/analytics` |
| GET | `/api/audit/analytics/exchange-comparison` |
| GET | `/api/audit/analytics/whale-correlation` |
| GET | `/api/audit/coach` |
| GET | `/api/audit/coverage` |
| POST | `/api/audit/download-token` |
| GET | `/api/audit/history` |
| GET | `/api/audit/report` |
| POST | `/api/audit/run` |
| GET | `/api/audit/score` |
| GET | `/api/audit/share/:userId` |
| GET | `/api/audit/trades` |
| PATCH | `/api/audit/trades/:tradeId/note` |
| GET | `/api/audit/trades/export` |
| GET | `/api/audit/v2` |
| GET | `/api/audit/orders-summary` |
| GET | `/api/audit/orders-ledger` |
| GET | `/api/audit/order-months` |
| GET | `/api/audit/cost-by-day` |
| GET | `/api/audit/verify` |
| GET | `/api/audit/exceptions` |
| PATCH | `/api/audit/exceptions/:orderId` |
| GET | `/api/audit/orders/:orderId/replay` |
| GET | `/api/audit/rankings` |
| GET | `/api/audit/venue-comparison` |
| GET | `/api/evidence/public-key` |
| GET | `/api/evidence/pack` |
| POST | `/api/evidence/verify` |
| POST | `/api/analytics/event` |
| POST | `/api/auth/forgot-password` |
| GET | `/api/auth/github` |
| GET | `/api/auth/github/callback` |
| GET | `/api/auth/google` |
| GET | `/api/auth/google/callback` |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` |
| POST | `/api/auth/oauth/exchange` |
| POST | `/api/auth/refresh` |
| POST | `/api/auth/register` |
| POST | `/api/auth/resend-verification` |
| POST | `/api/auth/reset-password` |
| POST | `/api/auth/verify-email` |
| POST | `/api/check/sample` |
| POST | `/api/connect/` |
| GET | `/api/health` |
| GET | `/api/webhooks/` |
| POST | `/api/webhooks/` |
| GET | `/api/webhooks/deliveries` |
| DELETE | `/api/webhooks/:id` |
| POST | `/api/webhooks/:id/test` |
| POST | `/api/jobs/review` |
| GET | `/api/jobs/:id` |
| GET | `/api/jobs/:id/events` |
| POST | `/api/onboarding/connect` |
| DELETE | `/api/onboarding/connections/:exchange` |
| POST | `/api/onboarding/sync` |
| GET | `/api/onboarding/sync/status` |
| GET | `/api/preflight/exchanges` |
| GET | `/api/openapi.json` |
| GET | `/api/ready` |
| GET | `/api/version` |
| GET | `/health` |
| GET | `/ready` |
| GET | `/version` |

## 3. ml-service (`ml-service`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Model names and feature flags |
| GET | `/ready` | Mongo reachable and `GROQ_API_KEY` set |
| GET | `/version` | Service version |
| POST | `/ml/agents/council` | One audit, return the full result. Body `mode`: `quick` (one model call, no specialists; the dashboard default) or `deep` (the 9-call Council; the API default). Deep costs 9 budget units, Quick 1; a refused Deep run answers 429 with `quick_available` |
| POST | `/ml/agents/council/stream` | Same run, streamed as server-sent events (Quick: `synthesis_done`, `gate_done`, `complete`; Deep adds `cited_values` just before `complete`: each specialist's cited values traced to packet fields, `agents/cited_values.py`, computed on read, not stored) |
| GET | `/ml/agents/council/stream/{run_id}` | Resume a Council stream: only the events after `Last-Event-ID` (header, or `?lastEventId=`), never a new run. 404 `stream_expired` (unknown, expired or another account's run), 409 `unknown_event_id`. See "Resumable Council stream" in §7 |
| POST | `/ml/agents/ask` | Ask your execution: a question about the caller's own past executions, answered from deterministic tools only (planner call, tools, answerer call, code checks). 2 budget units; demo accounts refused |
| GET | `/ml/agents/council/budget` | What is left of the account's and the day's audit budget, in units, and whether one more Deep or Quick audit is allowed |
| GET | `/ml/agents/council/runs` | Past runs for the account |
| GET | `/ml/agents/council/runs/{run_id}` | One persisted run |
| GET | `/ml/agents/council/telemetry` | Token and latency summary |
| POST | `/internal/measure` | Measurement v2 of the account's pending fills and orders (service token `typ: measure` from the backend only; ADR-0011) |
| POST | `/internal/score-v2` | Score the account under the current Scoring v2 version and store it in `scores_v2` (same service token) |
| POST | `/internal/csv-sample` | Check the committed sample broker file (`csv_import/sample/kraken_sample.csv`) with the same check as `/ml/csv/check` but reading recorded public trades (`csv_import/sample/public_trades.json`): no exchange call, so the market-data gate and a pause do not apply; service token for the account label `sample-file` only; the backend's `POST /api/check/sample` calls it after its limits |
| POST | `/internal/verify-v2` | Recompute the stored v2 score's integrity hash from its stored inputs and the version file (same service token) |
| POST | `/ml/csv/check` | Check a broker file (`kraken` or `mapped`): each fill against the public price at its second. Signed-in accounts only (demo ids refused); 200,000 characters, 200 fills, 6 checks an hour and 20 a day per account, one at a time per account, 2 at once in the service; nothing stored; a 418 or 429 from the market-data source pauses all checks |

Measurement and scoring (`ml-service`): `measure/` is the measurement layer. Pure formulas (`metrics.py`, `orders.py`, `fees.py`, registered in
`registry.py`, which generates the methodology page); data (`data/`: data.binance.vision daily files with mandatory checksums, REST aggTrades
windows with a gap check, public 1-minute klines, a Parquet cache); `service.py` is the idempotent job (the trade rows are the outbox) that
measures fills and orders and stores them in `order_measurements` with lineage. `scoring_v2/` calibrates and applies the versioned score.
`expected_cost/` holds the square-root impact model, split conformal intervals and the hook that supplies the hour before an order (daily
files offline, klines in production). `csv_import/` reads broker files and compares fills with public prices. `dp_baselines/` is a tested
differential-privacy mechanism that no route uses. `demo_v2/` rebuilds the three demos from real prints (offline). The open-source
`packages/fillscore-metrics` is generated from `measure/` by `scripts/sync_metrics_package.py`.

Pipeline: deterministic metric packets (`agents/metrics`) → four specialists (liquidity, fee, alpha,
risk) → bounded two-round prosecution/defense debate → synthesis (structured recommendations) →
placeholder rendering (`agents/render.py`) + blocking grounding (`agents/grounding.py`: regenerate once,
then redact stray numerals) → counterfactual verifier (`agents/verification.py`, `agents/counterfactual.py`:
replay the user's trades, one forced re-reason, then drop) → persistence. Models come from
`agents/llm_router.py` and `config/llm_routes.yaml`. Errors reach the
browser only as typed codes (`RATE_LIMIT_EXHAUSTED`, `DB_UNAVAILABLE`, `NO_DATA`, `INTERNAL`) with
fixed messages. A run budget (`config/budget.py`) refuses runs past the free-tier allowance instead
of letting a mid-run 429 degrade the result into default verdicts. `config/env_loader.py` fixes env
precedence: real environment, then `backend/.env` for shared keys, then `ml-service/.env`.

Post-trade analytics (4a, additional only; never an input to the FillScore composite or the demo grades):
`marketdata/` fetches Binance public 1s klines (SHA-256 verified, disk cache) and reads the price at
t+1/5/30/60/300 s after each fill (`price_path.py`, staleness cap 5 s, else null). `agents/metrics/markout_packet.py`
(`markout.*`, sign: positive = price moved in the trader's favour) and `spread_estimators.py` (`spread.*`,
Corwin-Schultz and Abdi-Ranaldo, the smaller is used) feed `maker_instead_of_taker`, which is now
`0.5 * (fee + half-spread - adverse selection)` (`spread_aware=False` keeps the fee-only model). Per-trade fields
`postPrices`, `spreadBps`, `halfSpreadBps`, `markoutVersion` are written only by `scripts/backfill_markouts.py`
(dry run by default). The backend mirrors the markout convention in `backend/src/analytics/markouts.ts` for the
analytics card.
`FILLSCORE_TRACING=0` (set by `tests/conftest.py`) turns off Langfuse export and Sentry in tests.

## 4. Frontend (`frontend/app`)

| Route | Purpose |
|---|---|
Design v5 (2026-11-24; rules in `DESIGN.md`; tokens in `app/ui/tokens.css`: themes Light, Dark and System through next-themes,
data-theme `light` | `dark`, storage key `fs-theme-v5`; the roots are the paper tone for marketing, the receipt and the stamp, and
`[data-app]` (set by `app/app/layout.tsx` and, for portals, `AppScope` on `<body>`) gives the app its neutral grey ground and white cards;
fonts in `app/fonts.ts`: Geist Sans for UI text and figures, Cal Sans for titles, Geist Mono for ids, hashes and code
(design v9); printed objects in `app/ui/paper.css`, the frame in `app/ui/appshell.css`). App screens render
inside `app/components/appshell/AppFrame.tsx` (the persistent frame in the layout of `app/app/(shell)/`: a left sidebar of nine nouns with lucide
icons in three groups (Home, Costs, Orders, Fills; Review: Flagged orders, Comparisons, AI review; Tools: Reports, Check an exchange export), a rail
from 1024 to 1279 px, a phone top bar, a bottom bar of four with a Vaul More sheet, the provenance banner (`ProvenanceBanner`), the page header with
a title, one sentence, the disabled period label (`PeriodLabel`) and the page's actions, and the ⌘K `CommandMenu`, a dynamic import mounted on its
first open). Page blocks (`app/ui/blocks.tsx`: Tile, Card, CostBreakdown, GradeRange); Recharts charts (`app/ui/charts/AppCharts.tsx`, loaded by the
pages that draw them) and the hand-drawn `CompareBars`.
Pages report their header with `AppPage` (`appshell/shellContext.tsx`) and own their data. Settings has its own shell
(`SettingsShell`, "Back"). The marketing site and the docs use `components/marketing/MarketingNav` (four items, Log in, Open
the demo; a Vaul Menu sheet on phones) and `SiteFooter` (Product, Docs, Trust, Legal). Old addresses answer 308 from
`frontend/legacyRedirects.mjs` (imported by `next.config.mjs`, tested). The feature code stays in its folders:
`app/dashboard/` (`DashboardContent` and the server half `DashboardRoute`/`demoInitial.ts`, Home's `AskHome` and tiles, `CostsView`, `OrdersView`, `RulesView` (Flagged
orders), `RankingsView` (Comparisons), `ScoreRecord`), `app/trades/` (the Fills ledger), `app/check/`, `app/settings/` (Settings with its left list of seven sections,
`ConfirmDialog` for destructive actions, `usageView.ts`), `app/onboarding/` (Connect). Primitives in `app/ui/` (ValueState, GradeChip as a small stamp, GradeStamp, Button,
Panel and Card, EmptyState, Fold, ConfirmDialog, PenMarks and the seeded strokes of `pen.ts`, `hash.ts`, charts in `app/ui/charts/`: AppCharts (Recharts), CompareBars,
RankPlot, `ticks.ts` for round axis ticks); shadcn/ui components in `components/ui/`. The v4 overview, month tape, home figures, Patterns, whale and markout views were
removed (design v5 step 6). The order receipt is `app/dashboard/OrderReplay.tsx` (Radix Dialog on a desktop, Vaul on a phone). Performance (design v5 step 7): only the
theme and sign-in providers are in the root layout; the tooltip provider and the toast mount are in `app/app/layout.tsx`; Sonner loads on the first toast; Sentry loads after the
page is complete and idle (`lib/sentryLazy.ts`, early errors queued); the phone More sheet (Vaul) loads on first press; for a demo account the first figures are fetched on the
server (`dashboard/demoInitial.ts`, `no-store`). The public pages (design v9) use the v8 system
(`app/ui/v8/v8.css`, scoped to `[data-v8]`) with their sections in `app/ui/v8/site.css`; the home's pieces are in `components/home/` and
`components/marketing/PlayOut.tsx`, the one component that loads GSAP ScrollTrigger (dynamic import; the server sends the finished frame). The order
of `/how-it-works` is `app/lib/landing/heroData.ts` over `app/lib/landing/fixtures/`. Motion is used only by the AI review (`MotionConfig` inside it); the Sonner toaster
(`app/ThemedToaster.tsx`) mounts on the first toast. Visual QA: `e2e-shots/audit5.ts` (23 pages by 5 viewports by light and dark: text size, caps runs, axe, phone tap targets, CLS;
iPhone 15 in real WebKit), `e2e-shots/lighthouse5.mjs` (Lighthouse mobile, medians of 3), `e2e-shots/mock-server.ts` (the offline fixtures as an HTTP server), `scripts/first-load-js.mjs`
(First Load JS per route); older scripts (`qa3.ts`, `look.ts`, `keys.ts`) are kept for reference.

**The demo needs no running API** (2026-12-24). Render's free plan stops both services when idle, and the demo accounts never change, so the site stores
the API's own answers for the three accounts in `app/lib/demo/answers/` (about 1.1 MB: whole history, every receipt, the PDF and CSV, and all 496 periods of whole
days of January 2024; plus the recorded AI reviews and the sample file's check). `demoRewrites.mjs` sends a signed-out demo read of `/api/audit/*` to
`app/demo-answers/`, which serves the stored answer or, for an address that is not stored, asks the API; the server's own reads use the same store
(`lib/demo/store.ts`). A browser without the login cookie is told "no session" by the site itself, so no page waits for the API to say so. What still needs a
live service: a question to Find orders or Ask about the method, a signed report, a check of the visitor's own file, and any account.
The stored answers cannot drift: `backend/src/demoAnswers` runs the real API over the committed demo files and compares it with the site's own resolver for
every address (write them again with `WRITE_DEMO_ANSWERS=1`), `ml-service/tests/test_export_demo_reviews.py` does the same for the two ml-service files
(`scripts/export_demo_reviews.py`), and `npm run test:asleep` uses the demo with an API that never answers. All of it is off under `FILLSCORE_E2E`.

| `/` | Home (design v9): the Trade Inspector on one real fill, "Five minutes after one fill" (scrolling is time), four working pieces of a demo account, the hash check, the MCP and API tabs, the three finished audits. It calls no API: figures come from `app/lib/home/home-data.json` (made by `e2e-shots/home-data.ts` from the offline demo build) and `public/trade/manifest.json` |
| `/how-it-works` | One order in three steps: the public prints around it (`OrderPlot`), its receipt, the served demo grade |
| `/llms.txt` | A static index of the documents for language models |
| `/demo` | The choice of trader: three cards (name, line, total cost, orders, period, the synthetic line, an Open button) |
| `/docs`, `/docs/mcp`, `/docs/package` | Docs hub; the MCP client runbook and the metrics package README, rendered from copies in `app/docs/content/` (drift-tested) |
| `/evals` | Public, read-only (D1, 2026-12-05): what the offline evaluation of the AI review measured. It renders the three result files in `app/evals/results/` (copies of `ml-service/evals/results/*.json`, made by `python -m evals.export_results`; CI runs it with `--check`), each with its command, source files, date and caveats. The page computes nothing: a test scans its printed numbers against the files, and a drift test compares the copies with their source |
| `/docs/webhooks` | The webhook guide (C2, 2026-12-05): events, the request, the signature check; the Node and Python verify programs shown are the files in `app/docs/webhooks/examples` (tested against a signature made by Python's `hmac`) |
| `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/verify-email` | Account flows |
| `/app` | Home, "Ask FillScore": a demo account plays recorded answers of the Ask agent (labelled, no input); a signed-in account with measured orders asks live (2 budget units a question); without measured orders Ask is disabled. Key figures under it: the total and the small grade stamp |
| `/app/costs` | Costs: four KPI tiles, where the cost came from, the costliest orders, the cost by order type, the grade card (with the locked v1 grade), against the cost estimate, what it covers |
| `/app/orders` | The orders ledger (Cost ($) and Cost (bps) by default; row cards on phones) and the thermal receipt with a chart of the stored public trades (a Radix dialog on a desktop, a Vaul drawer on a phone) |
| `/app/flagged`, `/app/compare` | Flagged orders (the exception queue with review states); Comparisons (median cost per group with 90% whiskers, "Too few orders to compare") |
| `/app/review` | AI review: Short review (1 AI call) and Full review (9 AI calls), the summary first, four sections |
| `/app/reports` | Signed reports (a demo account gets one line and no stamp; a real account a list with Download and Verify), the record behind the grade, the rule-based (v1) details |
| `/app/fills` | The fills (filters, CSV export, notes); one page, no Patterns tab |
| `/app/check` | Check an exchange export; opens signed out and in demo mode, runs for a signed-in account |
| `/app/settings` | Settings with its own shell and a left list (`?section=`: Account, Exchanges, API keys, Webhooks, Usage, Data and privacy, About); a destructive action is confirmed in a dialog; Usage prints the AI review allowance |
| `/app/connect` | Connect Binance, Bybit or OKX with a read-only key, then sync |
| `/dashboard`, `/trades`, `/analytics`, `/check`, `/settings`, `/onboarding`, `/app/overview`, `/app/rules`, `/app/rankings`, `/app/council`, `/app/evidence` | Permanent 308 redirects, one hop to the final page above, the rest of the query kept (`legacyRedirects.mjs`, no chains, tested) |
| `/verify` | Check a signed report (evidence pack) in the browser, one drop zone (WebCrypto Ed25519, `@noble/ed25519` fallback); nothing is uploaded |
| `/methodology` | The method and the scoring version, generated from the code |
| `/design-lab` | Development only (404 in production): the design v3 prototypes (its fonts are plain `@font-face` in its own CSS, so no production page loads them); the v5 prototype was removed and the guard spec still lists its paths |
| `/share/[userId]` | Public score card for demo accounts, with Open Graph image |
| `/terms`, `/privacy` | Legal pages |
| `/api/preflight` | Server route that probes Binance, Bybit and OKX reachability from the frontend host |

## 5. Data model (MongoDB, database `fillscore`)

| Collection | Notes |
|---|---|
| `users` | Email, bcrypt hash or provider ids, `emailVerified`, `plan` |
| `refreshtokens`, `passwordresettokens`, `emailverificationtokens`, `oauthcodes` | Hashed, TTL-expired |
| `exchangeconnections` | One per account and exchange; key, secret and (OKX) passphrase are AES-256-GCM payloads |
| `trades` | Native `fee` and `notional`; `dataSource` immutable; `exchange` is `binance`, `bybit` or `okx` |
| `audits` | One canonical document per account (unique `accountId`) |
| `audithistories` | Append-only snapshots, edits refused, deletes allowed for erasure |
| `orders`, `fee_snapshots` | Binance orders and the account's commission rates, from the sync |
| `order_measurements` | One measurement per order (shortfall terms, `expectedCost`, lineage refs), written by the ml-service |
| `scores_v2` | Scoring v2 results with `costVsExpected` beside them, written by the ml-service |
| `exceptionreviews`, `analyticsdailies`, `syncjobs`, `api_keys` | Review states; anonymous daily counters; the sync lock and status; personal API keys (hash only) |
| `order_aggregates`, `order_aggregate_meta`, `order_aggregate_dirty` | Derived, rebuildable order aggregates per account and UTC day (schema version 1), the build readers use, and "this day changed" marks (see below) |
| `marketcaches` | Kline cache, 24 hour TTL |
| `jobs`, `webhook_endpoints`, `webhook_deliveries` | Background jobs (TTL: 30 days after `finishedAt`); webhook endpoints; delivery records (TTL: 30 days after `createdAt`) |
| `council_runs` | Persisted Council runs (written by ml-service; `created_at` is an ISO string) |

`dataSource` (`synthetic-demo` or `real-user`) is set once and enforced at schema level. Demo trader
behaviour is synthetic. In the three Binance demos, MARKET fill prices come from real public prints,
while LIMIT fills are offsets from a real 1-minute open with slippage set to 0. M2 rebuilt the three Binance
demos from real prints (`ml-service/demo_v2/out/`); their trades carry no per-trade v1 fields, so every v1-only
view says "not computed for this data" and the measured views (`/api/audit/orders-summary`, v2 components) take
its place. `demo-bybit`, `demo-okx` and `demo-multi` were removed from the product on 2026-11-13 (their Atlas
data is kept; `demo-bybit` returns in M6 with Bybit measurement). Whale bursts and markout prices are real public data.

Orders ledger (design v3 fixes, 2026-11-21): `GET /api/audit/orders-ledger` (`services/orderLedger.ts`, computed on
read from `orders`, `trades` and `order_measurements`) returns `counts` {orders, withFills, fills, unrecorded} (the same
`orderCounts()` that `/api/audit/orders-summary` now returns as `counts`) and one row per stored order, filled or not,
then per group of fills without a stored order: status, placed time, first and last fill, fills, quantity, notional,
fees, maker share and `cost` {usd, bps} (totalBps x intendedNotional / 10,000, the receipt's formula; null if not
measured). The Orders page reads it whole; Home and Costs ask for five rows with `sort=cost&limit=5` (highest measured
cost first, unmeasured last; the answer names its sort in `sort`). Size for demo-moderate's 245 orders: 109,678 bytes,
20,482 gzip. `/api/audit/orders-summary` also returns `byType` {all, market, limit, other} (`totalsByType()`, the
shortfall totals per order type family; LIMIT_MAKER counts as limit; the families add up to `all` in dollars and
orders), read by the overview's All / Market / Limit switch. `summariseOrders()` (also in the evidence pack) is unchanged.

Order aggregates (order of 2026-12-05, `backend/src/services/orderAggregates/`): `GET /api/audit/orders-summary` (whole history,
a window, `compare=previous`) and `GET /api/audit/cost-by-day` read stored aggregates instead of summing every fill and
measurement on read. One bucket per account and UTC day of order placement holds the mergeable inputs of every figure (counts by
status, term sums, the per-order values the medians need, the ledger counts); a window is the merge of its days. A UTC day the
window cuts, and a day marked dirty, are computed from the raw documents with the same `contribution.ts`. An account with no
current build is answered by the read-time code (`services/orderSummaryLegacy.ts`, unchanged), which is also the oracle of the
property test. Writers write data first and mark the affected days second (sync via `queueFill`/`queueOrder` and a flush at the
end of `syncAccountTrades`; the measurement job via `ml-service/measure/aggregate_marks.py`); a refresh recomputes a marked day
and deletes the mark only if its sequence number is unchanged; a sweeper (60 s) folds leftover marks. A full rebuild writes a new
build, flips `order_aggregate_meta`, then deletes the old build (`npm run aggregates:rebuild`, refuses a non-local database unless
`--i-understand`; the address comes only from `MONGODB_URI` through the environment loader `src/config/env.ts`, never from
the command line; `--help` says so). The aggregates are derived data: not in the account export, removed with the account.

Canonical v1 demo scores (the frozen, published audits): `demo-disciplined` 95.885 (A), `demo-moderate` 84.809 (B),
`demo-aggressive` 60.675 (C).

## 6. Build status

| Area | State |
|---|---|
| Scoring engine, audits, history, analytics, attribution | Built |
| Binance, Bybit, OKX connection with read-only key verification and one shared sync path | Built; Bybit and OKX key checks follow each exchange's documented permission fields and have not been run against live keys |
| Auth: JWT, rotation, OAuth, CSRF origin check, email verification, password reset | Built |
| PDF and CSV for signed-in users | Built (link tokens) |
| Agent Council, evaluation harness, cost telemetry | Built |
| Measurement v2, Scoring v2.3.0, expected cost, explain routes, evidence packs and `/verify`, MCP server and API keys, broker-file check, scheduled re-sync | Built (reports in `docs/milestones/`) |
| Perpetual funding costs; EVM DEX wallet audit; cryptographic proof of where trades came from; CCXT for Bybit and OKX | Not built (`docs/PROGRESS.md` waiting items 16 and 19, `docs/research/ZKTLS_FEASIBILITY.md`); CCXT shadow comparison built, not yet run live |
| CI (backend, frontend, ml-service tests, typecheck, frontend build, gitleaks secret scan of the full history) | Built (`.github/workflows/ci.yml`) |
| Whale correlation | Sample accounts only; connected accounts get an explicit "unavailable" response |

## 7. Known gaps

Deployed: Render Frankfurt (backend and ml-service) and Vercel (frontend); see `docs/DEPLOY.md`.
Binance reachability from the host is checked by `scripts/smoke_prod.sh`. Error tracking (Sentry on
all three tiers) and Council tracing (Langfuse) are in place; see `docs/OBSERVABILITY.md`. OpenTelemetry
tracing (order of 2026-12-05) is in all three tiers and **off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set**:
W3C `traceparent` continues frontend server -> backend -> ml-service -> model and database calls,
`x-request-id` goes backend -> ml-service, and every exported span passes a redacting exporter
(`backend/src/observability/{tracing,otelRedact,requestContext}.ts`, `frontend/instrumentation.ts` +
`frontend/lib/{serverTracing,otelRedact}.ts`, `ml-service/observability/{otel,request_log}.py`). Background work (order of 2026-12-05, C1) is a
Mongo-backed job queue in `backend/src/jobs/` (`queue.ts` operations, `worker.ts` loop, `handlers.ts` per type) over the
`jobs` collection (`models/Job.ts`): the sync (`POST /api/onboarding/sync`, 202 `{syncId, jobId}`) and the full AI review
(`POST /api/jobs/review`, 202 `{jobId}`, the ml-service runs `/internal/review`) are jobs; `GET /api/jobs/:id` and the SSE
`GET /api/jobs/:id/events` (`Last-Event-ID` resumes) read them. **At-least-once**: a job is claimed with a lease (60 s,
renewed every 20 s); a worker that dies leaves it leased and any worker takes it over once the lease runs out (attempt
counted); a failure retries after 30 s, 60 s, 120 s... (cap 15 minutes) and the last allowed attempt ends the job `dead`;
an `Idempotency-Key` makes a repeated POST return the first job; one job per account and type runs at a time (a unique
partial index on the leased slot). Handlers are safe to repeat (the sync upserts; a repeated review reuses the Council's
content-hash cache, and every attempt of a review job sends the job id as `chargeKey`, which the ml-service budget charges
once, so a retried review pays for one audit). A job that ends `dead` releases what it held: a sync job's lock is set
`failed: lease_expired` at once (`releaseSyncLockOfDeadJob`), not after the lock's 15-minute lease. A worker that hangs
without heartbeats but is still alive loses its job this way and its sync could overlap a new one; the sync's own writes are
upserts and its `finish` is filtered on its syncId, so the late result is dropped. Retention: a finished
job carries `finishedAt` and a TTL index deletes it 30 days later (queued and leased jobs have no `finishedAt` and never
expire; jobs finished before 2026-12-15 have none and are not deleted by it); `webhook_deliveries` expire 30 days after `createdAt`. The worker starts in `index.ts` (not in tests; a route also kicks it right after enqueueing).
Webhooks (C2) ride the same queue as `webhook` jobs: `backend/src/webhooks/` (`signature.ts` HMAC-SHA256 over `<t>.<body>`
in `FillScore-Signature: t=<unix>,v1=<hex>` with a 5-minute tolerance, `urlGuard.ts` SSRF checks, `deliver.ts` transport and
handler, `service.ts` events, `secrets.ts`), models `WebhookEndpoint` (signing secret AES-256-GCM, bound to account and
endpoint, shown once) and `WebhookDelivery` (body sent plus an attempt log of time, HTTP status, duration; the receiver's
answer is never stored), routes `/api/webhooks/*` (login token only), events `sync.completed` (from the sync job's own
result) and `audit.ready` (a full review's run id). An endpoint must be https, carry no credentials and resolve only to
public addresses; this is checked when it is saved, at every attempt, and again when the socket connects (`guardedLookup`,
against DNS rebinding); a redirect is never followed. Settings > Webhooks and `/docs/webhooks` are the UI and the guide.
GDPR export
and erasure are `GET /api/account/export` and `DELETE /api/account/`.

- **Scoring v1 is rule-based and partly inaccurate** (1-minute arrival proxy, high–low spread
  heuristic, hand-picked hours). See `docs/research/AUDIT_2026-11.md`; measurement v2 and Scoring v2
  are specified in `docs/superpowers/specs/2026-11-07-measurement-v2-design.md`.
- **Demo data is only partly real** (see §5). No real-user trade has been scored yet.
- **Council replay** endpoint does not exist; runs are persisted but not replayable.
- **Resumable Council stream (single instance).** Every Council SSE event carries an `id:` (1, 2, 3, ... per run); `agents/stream_store.py`
  keeps a run's events in this process's memory (at most 32 runs, 300 events each, a finished run for 10 minutes; an unfinished run is not
  expired) and the pipeline no longer depends on the connection that started it. The response header `X-Council-Run` names the run; a
  client that lost the connection calls `GET /ml/agents/council/stream/{run_id}` with `Last-Event-ID` and receives only the later events;
  a comment line (`: keepalive`) every 20 s keeps an idle stream open. **Limit:** the events live in one process. A restart or redeploy
  loses every unfinished run and all kept events, and a second instance would not know the first one's runs; the client then gets
  `stream_expired` and the page says the audit was not started again (a finished audit is still served from `council_runs`, by content hash).
- **State is per instance:** rate limiters, the API-key limiter, the CSV-check budget and the Council run budget live in memory, and the
  scheduled re-sync runs only while the free instance is awake. Running more than one instance needs a shared store (ROADMAP G1).
  The exception is Binance's 418/429 pause: each governor stores the last one (host, status, Retry-After, until-time, renewals) in the
  `binance_pauses` collection (one small document per host) and a restarted instance reads it before sending anything.
- **No billing or quotas per plan** (ROADMAP G3). Stripe is prepared behind `BILLING_ENABLED` (off): `POST /api/billing/checkout` and
  `POST /api/billing/webhook` answer 404 while it is off; the webhook verifies Stripe's signature and only sets `users.plan`. No Stripe
  account exists, so it has never met the real service, and no route checks the plan yet.
- **Prompt injection:** the Council receives numeric packets only; Ask answers come from deterministic tools with output guards that were
  red-teamed offline (178 test items in `ml-service/tests/test_ask_redteam.py`, counted 2026-12-04; how they were found: `docs/milestones/M5.md`); there is no `ENCRYPTION_KEY` rotation tooling (ROADMAP G4).
- **Cost vs expected is fitted on January 2024 only;** the Kraken file reading is built from documentation and not yet checked against a
  real file; the MCP App has not been tried in a real client.
- **Bybit and OKX** connectors have not been run against live keys.
- **Git history** contains credentials from before they were moved to the environment. They are
  rotated, and the history is deliberately not purged (clones and forks keep it; ROADMAP R6-G13).
  The CI job `secrets` scans the full history with gitleaks (`.gitleaks.toml`, known findings in
  `.gitleaksignore`) and fails on any new finding.
