# FillScore: Software Requirements Specification

Format: IEEE 29148 style. Written on 2026-12-15 from the code in this repository (commit `5607b75` and the working tree after it), not from older
documents. **Refreshed on 2026-12-17 (order of that date, Part B, item B7)** for the coverage statement (FR-19a, F10), key rotation (FR-03, section 11), the two new
features (FR-30 Ask the method, FR-31 query plan, sections 6.5 and 6.6), the widened dependency audit gate, the test counts of section 10 and the traceability table. Every claim carries a file path (relative to the repository root, `path:line` where a line matters) or a command. A claim I did not
check says "not verified". Counts of tests are measured by the commands in section 10 on the same day.

Reader: a researcher, an engineer or another language model that must understand FillScore without reading the code.

---

## 1. Purpose, scope, definitions, references

### 1.1 Purpose

FillScore is a transaction cost analysis (TCA) service for crypto traders. A user gives it a read-only exchange API key (or a broker CSV file).
FillScore measures how well the user's **past** orders were executed against public market data and reports the cost. It never predicts a price,
never signals a trade and never advises (`CLAUDE.md` product rule 1; `docs/agent/MASTER_BRIEF.md` invariant I1). Language models label and
explain; every number a user sees comes from deterministic code (invariant I2).

### 1.2 Scope

In scope: account and key management; trade and order sync from Binance, Bybit and OKX; measurement against Binance public prints (spot only);
two scores (v1 rule-based and frozen, v2 measured); expected cost per order; cost views; exception review; signed evidence packs; AI review
(Quick, Deep) and Ask with typed claims; saved views; personal API keys, an OpenAPI description, an MCP server, signed webhooks; two published
packages; a broker CSV check; public pages (methodology, evaluations, status, changelog, demo).

Out of scope, by rule: predictions, signals, advice, trade execution, withdrawals, custody, a model that writes a number.

### 1.3 Definitions

| Term | Meaning in this document |
|---|---|
| TCA | Transaction cost analysis: measuring what an execution cost against a benchmark. |
| bps | Basis point, 1/10,000 of a price or notional. Spread and impact figures are in bps of the mid price at the fill (`ml-service/measure/metrics.py`). |
| Fill | One execution (a "trade" on the exchange). Many fills can make one order. |
| Order | A request to trade. An order has an id, a type (MARKET, LIMIT), a final status. |
| Mid | `(ask proxy + bid proxy) / 2`, where the proxies are the last buyer-initiated and last seller-initiated public prints strictly before the fill, each at most 5,000 ms old (`ml-service/measure/benchmarks.py`). It is a proxy: Binance spot order-book history is not available. |
| Effective half-spread | `D * (fill - mid) / mid * 1e4`, D = +1 buy, -1 sell (`metrics.py:38`). |
| Realized half-spread, price impact | Same form against the mid after horizon h (1, 15, 60, 300 s); effective = realized + impact is checked on every fill (`metrics.py:92`). |
| E/Q | Effective half-spread divided by the quoted half-spread (`metrics.py:85`). |
| Implementation shortfall | Perold's cost of an order against its arrival mid, split into execution (spread, impact/timing), opportunity (unfilled part) and fees (`ml-service/measure/orders.py:56`). |
| Taker / maker | Aggressive fill (crosses the spread) / passive fill (rests on the book). |
| Provenance | `dataSource`: `synthetic-demo` or `real-user`. Set once; immutable (`backend/src/models/Trade.ts`). |
| ValueState | The three display states of a value: `measured` (with sample size), `insufficient` ("insufficient data"), `not-computed` ("not computed for this data") (`frontend/app/ui/ValueState.tsx:21-24`). |
| Council / Deep | The nine-call AI review. Quick is the one-call review (`ml-service/agents/`). |
| Ask | "Ask your execution": a two-call question answer built from typed claims (`ml-service/agents/ask.py`). |
| Typed claim | A sentence the model picks from a fixed list of code-owned past-tense templates and fills with ids; code writes the number (`ml-service/agents/ask_claims.py`). |
| Placeholder grounding | A model may write `{{key}}`, never a digit; code fills the value (`ml-service/agents/render.py`). |
| Locked grade | A v1 demo grade that a test pins (`backend/src/scoring/__tests__/gradeInvariance.test.ts`). |

### 1.4 References

- Repository rules: `CLAUDE.md`, `docs/agent/MASTER_BRIEF.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DESIGN.md`.
- Methods: `docs/methodology/measurement-v1.0.0.md`, `ml-service/scoring_v2/versions/v2.3.0.json`, `ml-service/expected_cost/versions/ec1.0.0.json`,
  decisions `docs/research/decisions/ADR-0001` to `ADR-0018`.
- Evidence of results: `docs/EVALUATION.md`, `docs/PERFORMANCE.md`, `ml-service/evals/results/*.json`, `docs/research/LOG.md`.
- Perold, A. F. (1988), "The implementation shortfall: paper versus reality", Journal of Portfolio Management (cited in `ml-service/measure/orders.py`).
- Binance Spot API and data portal (`https://data-api.binance.vision`, `https://data.binance.vision`), as cited in `ml-service/measure/data/`.

---

## 2. Product perspective

### 2.1 Users and roles

| Role | Who | How they reach the product | Rights |
|---|---|---|---|
| Visitor | anyone | public pages; `/demo`; read-only demo accounts (`demo-disciplined`, `demo-moderate`, `demo-aggressive`) | read demo data; no writes (`backend/src/middleware/resolveAccount.ts:24-49`) |
| Account owner | a registered trader | email and password, Google or GitHub sign-in | own data only; connect keys; sync; read; export; delete |
| API client | a developer or an AI client of an owner | personal API key `fsk_...` with scopes `read:orders`, `read:fills`, `read:score`, `read:reports`; or the MCP server | GET and HEAD only on scoped routes (`backend/src/services/apiKeys.ts`) |
| Webhook receiver | a developer's server | HTTPS endpoint the owner registered | receives signed `sync.completed` and `audit.ready` events |
| Operator | the owner of the deployment (Deepanshu) | Render, Vercel, Atlas dashboards | outside the product |

There is no team, organisation or administrator role in the code (not found by `grep` for roles in `backend/src/models/User.ts`: fields are `plan` free|pro|enterprise only).

### 2.2 Product rules (non-negotiable)

1. Audit the past only; past-tense findings; no advice (I1).
2. A language model never originates a number (I2). Numbers in model text are placeholders filled by code; unsupported numbers are removed.
3. Exchange keys are read-only and encrypted: a key with trade or withdraw rights is refused before storage; AES-256-GCM at rest (I3).
4. Provenance is immutable and visible (I5).
5. Published grades never change silently: v1 is frozen; its three locked demo grades are 95.88542572161496 (A), 84.80888516669383 (B), 60.67469266790485 (C) (`CLAUDE.md`; `gradeInvariance.test.ts:8-12`).
6. No fabricated data: a value that cannot be measured is shown as "insufficient data" or "not computed for this data".
7. Correlation, never causation (I8): "coincided with", not "caused".
8. Free tier first (I6): no paid service or dependency without the owner's approval.

### 2.3 Constraints

- Measurement uses Binance public prints only. Bybit and OKX orders are stored but not measured (`ml-service/measure/service.py`, `VENUE_REASON`).
- Hosting is free tier: Render (sleeping instances), Atlas free cluster, Vercel. Budgets and several rate limits are in process memory (single instance).
- Language models are free-tier hosted models routed by `ml-service/config/llm_routes.yaml`; the budget is $0.
- Node 26 and Python 3.11 (`.nvmrc`, `ml-service/.venv`).

### 2.4 Assumptions

- A user's own trade history is the only per-user input; public prints are the benchmark.
- The exchange reports the aggressor side of public trades (Binance does; other venues: not verified).
- One backend instance and one ml-service instance serve production (in-memory budget and pause state; `ml-service/config/budget.py`).

---

## 3. System context and architecture

### 3.1 Services and deploy targets

| Service | Technology | Port | Deploy | Evidence |
|---|---|---|---|---|
| frontend | Next.js 16 App Router | 3000 | Vercel | `frontend/next.config.mjs`; `render.yaml` comments |
| backend (`fillscore-api`) | Express and TypeScript, Mongoose | 3001 | Render, Docker | `backend/Dockerfile:30`, `render.yaml:11-18` |
| ml-service (`fillscore-ml`) | FastAPI, Python 3.11 | 8000 | Render, Docker | `ml-service/Dockerfile:28`, `render.yaml:80-87` |
| MongoDB | Atlas, database `fillscore` | n/a | Atlas free cluster | `CLAUDE.md` |
| mcp-server | Node script (`fillscore-mcp` 0.2.0) | stdio | npm | `mcp-server/package.json` |
| fillscore-metrics | Python package 1.0.0 | n/a | PyPI | `packages/fillscore-metrics/pyproject.toml:8` |

Render deploys on `autoDeployTrigger: checksPass` (`render.yaml`). CI is `.github/workflows/ci.yml` (jobs in section 10).

### 3.2 External interfaces of the system

| Counterpart | Direction | Purpose | Guard |
|---|---|---|---|
| Binance, Bybit, OKX REST | backend out | key check, trade and order history, fee data | host allow-list, https only, no redirects (`backend/src/services/exchangeEgress.ts:16-21`) |
| Binance data (`data-api.binance.vision`, `data.binance.vision`) | backend and ml-service out | public aggTrades, klines | a weight governor with persisted 418/429 pauses (`backend/src/services/binanceGovernor.ts`, `binance_pauses`) |
| Groq, Google Gemini (OpenAI-compatible APIs) | ml-service out | AI review and Ask | router with per-model daily budgets (`ml-service/agents/llm_router.py`) |
| Resend | backend out | verification and reset email | `backend/src/services/emailService.ts` |
| Google, GitHub OAuth | backend in/out | sign-in | signed state cookie (`backend/src/config/oauthState.ts`) |
| Stripe | backend out/in | billing, off by default | flag `BILLING_ENABLED` (`backend/src/services/billing.ts:16`) |
| Sentry, Langfuse, OTLP collector | all tiers out | errors and traces, off when not configured | scrubbers (`backend/src/observability/scrub.ts`, `otelRedact.ts`) |
| Webhook receivers | backend out | signed events | SSRF guard (`backend/src/webhooks/urlGuard.ts`) |

### 3.3 Diagram

```mermaid
flowchart LR
  U[Browser: Next.js on Vercel] -->|/api rewrite, Bearer JWT| B[Backend: Express on Render]
  U -->|Council SSE direct| M
  AC[API client / MCP server] -->|Bearer fsk_ key, GET only| B
  B -->|service token, short-lived| M[ml-service: FastAPI on Render]
  B <--> DB[(MongoDB Atlas: fillscore)]
  M <--> DB
  B -->|signed read-only calls| EX[Binance / Bybit / OKX]
  B -->|public data| BV[data-api.binance.vision]
  M -->|public aggTrades, klines| BV
  M -->|LLM calls, free tier| LLM[Groq / Gemini]
  B -->|signed events| WH[Webhook receivers]
  B --> RS[Resend email]
  B -.->|off by default| ST[Stripe]
```

### 3.4 Data stores

MongoDB only (section 7). In-memory state: rate limiters (`backend/src/middleware/security.ts`), the ml-service run budget (`ml-service/config/budget.py`), Council stream state (`ml-service/agents/stream_store.py`), a 60 s exchange reachability cache.

---

## 4. Functional requirements

Format per requirement: input, processing, output, errors, files, tests. Paths are relative to the repository root. "Auth" names how the route identifies the account (`resolveAccount`: demo slug on GET, Bearer access JWT, or Bearer `fsk_` key; `backend/src/middleware/resolveAccount.ts:35`).

### FR-01 Registration, sign-in, email verification, password reset

- Input: email and password (`POST /api/auth/register`, `/login`); OAuth redirect (`GET /api/auth/google`, `/github`) and a one-time code (`POST /api/auth/oauth/exchange`); tokens for `/verify-email`, `/reset-password`.
- Processing: bcrypt password hash (`backend/src/utils/password.ts`); access JWT 15 min, refresh JWT 7 days stored hashed (`backend/src/utils/jwt.ts:4,20,24`); verification token 24 h, sha256-hashed, TTL index (`backend/src/services/emailVerificationService.ts`); email through Resend.
- Output: access token in the response body; refresh token in an httpOnly cookie.
- Errors: 401 bad credentials; 429 from `authLimiter` (15 per 15 min per IP) and a login-failure limiter (10 per 15 min).
- Not enforced: an unverified user is not blocked from any route (no gate found in `backend/src/routes`; see audit finding in `docs/AUDIT-2026-12.md`).
- Files: `backend/src/routes/auth.ts`, `backend/src/services/authService.ts`, `oauthService.ts`, `oauthCodeService.ts`, `passwordResetService.ts`, `backend/src/config/passport.ts`.
- Tests: `backend/src/routes/__tests__/auth.test.ts`, `loginThrottle.test.ts`, `oauthExchange.test.ts`, `oauthState.test.ts`; `backend/src/services/__tests__/authService.test.ts`, `emailVerificationService.test.ts`, `passwordResetService.test.ts`; `frontend/e2e/auth.spec.ts`.

### FR-02 Session and request origin check

- Input: `POST /api/auth/refresh`, `/logout`, `/oauth/exchange`.
- Processing: the refresh cookie is `httpOnly`, `secure`, `sameSite=none` in production and `lax` outside it (`backend/src/utils/cookieConfig.ts:20-40`). Because `sameSite=none` sends the cookie cross-site, these three routes require an exact `Origin` (or `Referer` origin) match against `ALLOWED_ORIGINS` (`backend/src/middleware/csrf.ts:20-45`). `GET /api/auth/me` and `/refresh` answer 204 when no cookie is present.
- Errors: 403 `csrf_origin_missing` or `csrf_origin_rejected`.
- Tests: `backend/src/middleware/__tests__/` (csrf), `backend/src/routes/__tests__/auth.test.ts`, `frontend/e2e/session.ts` helper.

### FR-03 Connect an exchange with a read-only key

- Input: `POST /api/onboarding/connect` with `exchange` (binance|bybit|okx), `apiKey`, `apiSecret` (each at most 256 characters), `passphrase` (OKX, at most 128) (`backend/src/validation/schemas.ts:57`).
- Processing: validates the key against the exchange before storing (`backend/src/services/keyValidation.ts`): Binance `GET /sapi/v1/account/apiRestrictions`, refuses if any permission flag other than `ipRestrict`, `enableReading`, `enableFixReadOnly` is true or if reading is off (lines 83-90); Bybit `GET /v5/user/query-api`, accepts only `readOnly === 1` (line 131); OKX `GET /api/v5/account/config`, accepts only when every `perm` item is `read_only` (lines 178-183). Then stores the three secrets encrypted with AES-256-GCM, 12-byte random IV, AAD bound to account, exchange and field (`backend/src/utils/encryption.ts`; `backend/src/services/keyEnvelope.ts`).
- Output: `{success, exchange}` only. Keys are never returned or logged.
- Errors: 400 `key_not_read_only` with the lists `disable` and `enable`; 401 `invalid_key`; 502 `network_error`; 500 `internal_error` for a fault that is not the exchange's answer; 429 from `connectLimiter` (5 per 15 min).
- Master-key rotation: `ENCRYPTION_KEY_PREVIOUS` is read as a fallback and a blob read with it is stored again under `ENCRYPTION_KEY` on next use (the envelope version `v` is a format version). Removing the previous key before every connection has been re-encrypted makes those credentials unreadable; `migrateKeyEnvelope` without `--apply` prints how many remain. Not verified: Bybit and OKX checks against live keys (`SECURITY.md`).
- Files: `backend/src/routes/onboarding.ts`, `backend/src/services/keyValidation.ts`, `keyEnvelope.ts`, `exchangeEgress.ts`, `backend/src/models/ExchangeConnection.ts`.
- Tests: `backend/src/services/__tests__/keyValidation.test.ts`, `keyValidationExchanges.test.ts`, `keyPermissionNames.test.ts`, `keyEnvelope.test.ts`, `exchangeEgress.test.ts`; `backend/src/routes/__tests__/onboarding.test.ts`.

### FR-04 Disconnect an exchange

- Input: `DELETE /api/onboarding/connections/:exchange`. Output: the connection is removed. Auth: login token only. Tests: `onboarding.test.ts`.

### FR-05 Sync history and scheduled re-sync

- Input: `POST /api/onboarding/sync` with `lookbackDays` (30, 90, 365 or 3650) and optional `extraSymbols` (at most 50); optional `Idempotency-Key` (8-128 characters) (`schemas.ts:65-68`).
- Processing: takes a lease lock (`SyncJob`, one per account, 15 min lease, 10 min wall-clock cap; `backend/src/services/SyncJobService.ts:13-14`), enqueues a `sync` job (`backend/src/jobs/`), ingests trades and orders (`backend/src/services/TradeIngestionService.ts`, `BinanceHistorySync.ts`, `BybitClient.ts`, `OKXClient.ts`), upserts on `(userId, exchange, symbol, tradeId)`, computes `feeUsd`, then asks ml-service to measure and score (FR-06, FR-08) with a service token (`backend/src/services/measureTrigger.ts`). The browser polls `GET /api/onboarding/sync/status`.
- Re-sync: every 10 min the scheduler starts at most 3 syncs for accounts stale for more than 24 h, skips `needs_attention` accounts and failures within 6 h (`backend/src/services/resyncScheduler.ts:14-18`); off when `RESYNC_ENABLED=false` or in tests.
- Output: 202 `{syncId, jobId}`. Errors: 409 `sync_in_progress`; a lease that runs out marks the job dead and frees the lock (`backend/src/jobs/handlers.ts`).
- Tests: `backend/src/services/__tests__/SyncJobService.test.ts`, `startBackgroundSync.test.ts`, `resyncScheduler.test.ts`, `TradeIngestionService.test.ts`, `BinanceBackfill.test.ts`; `backend/src/jobs/__tests__/`; `backend/src/routes/__tests__/syncJobRoute.test.ts`.

### FR-06 Measure fills and orders against public prints

- Input: `POST /internal/measure` (service token, `ml-service/main.py:228`).
- Processing (`ml-service/measure/service.py`): only Binance spot fills of `real-user` accounts; a fill younger than 305 s waits; the window `[t-5 s, t+300 s]` of public aggTrades is read from `data-api.binance.vision` in 30 min batches with an id-gap check; the mid and the per-fill metrics are in section 5; orders are rebuilt from fills grouped by `(symbol, orderId)` and the shortfall is computed (section 5.4). A fill with no fresh print gets `unmeasuredReason`, never a guessed value. Pending work is defined by `trade.measurement.version != MEASURE_VERSION` (an outbox).
- Output: `trades.measurement`, collection `order_measurements`; marks the affected UTC days dirty for the order aggregates (`ml-service/measure/aggregate_marks.py`).
- Errors: market-data failure stores nothing and leaves the work pending; an identity violation raises `IdentityError`.
- Tests: `ml-service/tests/measure/` (`test_metrics.py`, `test_metrics_properties.py`, `test_benchmarks.py`, `test_enrich_fill.py`, `test_orders.py`, `test_fees.py`, `test_service.py`, `test_internal_measure.py`).

### FR-07 Score v1 (rule-based, frozen)

- Input: `GET /api/audit`, `/score`, `/history`, `POST /api/audit/run`. Processing: `backend/src/scoring/engine.ts` (weights slippage 35%, fee 25%, timing 25%, exchange 15%; `engine.ts:188-191`). Frozen: no weight, formula or code change without the owner's approval. Output: score, letter grade, recommendations text.
- Demo accounts show their locked grades. Real accounts get a v1 grade only when the legacy audit path ran.
- Tests: `backend/src/scoring/__tests__/gradeInvariance.test.ts`; `backend/src/routes/__tests__/auditRun.test.ts`, `auditReadonly.test.ts`.

### FR-08 Score v2 (measured) and verification

- Input: `POST /internal/score-v2` (service token; demo refused), read by `GET /api/audit/v2`; `GET /api/audit/verify` (30 per hour).
- Processing: section 5.3. Stored in `scores_v2` with an integrity hash and the version file's SHA-256.
- Output: composite grade, components, bootstrap interval `band`, counts, `costVsExpected` (stored beside the grade, outside the integrity hash).
- Errors: "insufficient data" when fewer than 20 measured fills; `verify` answers `{match, storedHash, recomputedHash, resultMatch, scoringVersion}`.
- Files: `ml-service/scoring_v2/`, `backend/src/routes/audit.ts:265,404`. Tests: `ml-service/tests/scoring_v2/` (`test_aggregate.py`, `test_components.py`, `test_integrity.py`, `test_score.py`, `test_version.py`, `test_internal_score.py`); `backend/src/routes/__tests__/auditV2.test.ts`; `frontend/e2e/score-versions.spec.ts`, `verify-pack.spec.ts`.

### FR-09 Expected cost per order

- Input: MARKET orders of BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT with the previous 60 minutes of Binance 1-minute klines (`ml-service/expected_cost/runtime.py`).
- Processing: section 5.5. Output: expected cost and a conformal interval per order, and an account aggregate (at least 20 usable market orders, else "insufficient data").
- Errors: `None` with a reason for non-market orders, uncalibrated symbols, no context, size outside the fitted range.
- Tests: `ml-service/tests/expected_cost/` (`test_model.py`, `test_impact_and_conformal.py`, `test_calibrate.py`, `test_features.py`, `test_aggregate.py`).

### FR-10 Cost views over a period

- Input: `GET /api/audit/orders-summary`, `/cost-by-day`, `/order-months` with `from`, `to`, `compare=previous` (`windowQuerySchema`).
- Processing: reads precomputed per-UTC-day aggregates (`order_aggregates`) when a current-schema build exists, else the legacy read-time path (`backend/src/services/orderSummaryLegacy.ts`, kept as the test oracle); merged and finalized in `backend/src/services/orderAggregates/`.
- Output: totals in USD and bps with counts, by type, by day; windows and a comparison with the previous period. Pages: Home, Costs, Orders, Fills with a period picker (`frontend/app/app/`).
- Tests: `backend/src/services/orderAggregates/__tests__/` (property test over 40 seeded random accounts), `backend/src/services/__tests__/orderSummary.test.ts`, `costByDay.test.ts`, `window.test.ts`, `windowedReads.test.ts`; `frontend/e2e/period-picker.spec.ts`, `cost-by-day.spec.ts`.

### FR-11 Orders ledger, fills list, export, notes

- Input: `GET /api/audit/orders-ledger`, `/trades` (cursor pages), `/trades/export` (CSV; short-lived download token), `PATCH /api/audit/trades/:tradeId/note` (at most 500 characters).
- Processing: fills show measured values, "Against public trades" coverage (rule `fill-vs-public/1`, a lower bound), and ValueState wording for values not measured.
- Tests: `backend/src/routes/__tests__/ledgerPaging.test.ts`, `tradesCursor.test.ts`, `auditFillVsPublic.test.ts`, `downloads.test.ts`, `noteSymbolKey.test.ts`; `frontend/e2e/fills-against-public.spec.ts`.

### FR-12 Exceptions, replay, rankings, venue comparison

- Input: `GET /api/audit/exceptions`, `PATCH /api/audit/exceptions/:orderId` (states open, reviewed, dismissed), `GET /orders/:orderId/replay`, `/rankings?by=symbol|hour`, `/venue-comparison`.
- Processing: ranks with a "too few to tell" rule (`backend/src/services/rankWithNoise.ts`); a replay reads public prints around the order (`orderReplay.ts`).
- Tests: `backend/src/routes/__tests__/explain.test.ts`, `exceptionsPaging.test.ts`, `replayPrints.test.ts`; `backend/src/services/__tests__/exceptionQueue.test.ts`, `rankWithNoise.test.ts`, `venueComparison.test.ts`.

### FR-13 Reports

- Input: `POST /api/audit/download-token` (`kind` report|export), then `GET /api/audit/report?dl=...`. Output: a PDF built from stored numbers. Tests: `backend/src/routes/__tests__/downloads.test.ts`; `frontend/e2e/report-download.spec.ts`.

### FR-14 Signed evidence packs

- Input: `GET /api/evidence/pack?kind=scorecard|best-execution` (scope `read:reports`, 20 per 15 min); `POST /api/evidence/verify`; `GET /api/evidence/public-key`.
- Processing: an Ed25519-signed manifest over the pack files (`backend/src/services/evidencePack.ts`, `signingKey.ts`, key from `EVIDENCE_SIGNING_KEY`). Wording: "supports your documentation", never "compliant".
- Tests: `backend/src/services/__tests__/evidencePack.test.ts`, `signingKey.test.ts`, `verifyEvidenceScript.test.ts`; `backend/src/routes/__tests__/evidence.test.ts`, `evidenceLimits.test.ts`; `frontend/e2e/verify-pack.spec.ts`.

### FR-15 AI review (Quick and Deep)

- Input: `POST /api/jobs/review` `{symbol, mode: quick|deep}` (login token, 20 per 15 min, optional `Idempotency-Key`); then `GET /api/jobs/:id` or `/events` (SSE, at most 5 streams per account, 15 min each). Direct streaming from the browser: `POST /ml/agents/council/stream`.
- Processing: section 6. The job runs the ml-service review (`POST /internal/review`, service token); a retried job is charged once (`chargeKey`).
- Output: structured findings whose numbers are placeholders filled by code, a Benchmark line from the packet, per-verdict coverage confidence.
- Errors: 429 (account budget: 3 runs per hour; day cap 8 runs); 503 when the review is switched off; "degraded" runs show no overall rating.
- Tests: `ml-service/tests/test_council*.py`, `test_quick_deep.py`, `test_internal_review.py`, `test_review_charge_once.py`; `backend/src/routes/__tests__/jobsRoute.test.ts`, `jobsLimits.test.ts`; `frontend/e2e/council-demo.spec.ts`, `council-stream-resume.spec.ts`.

### FR-16 Ask your execution

- Input: `POST /ml/agents/ask` with a question of at most 300 characters (real accounts only; demos refused).
- Processing: section 6.3. Exactly two model calls; at most three claims; at most 600 characters.
- Tests: `ml-service/tests/test_ask.py`, `test_ask_claims.py`, `test_ask_tools.py`, `test_ask_http.py`, `test_ask_redteam.py`, `test_ask_compare.py`.

### FR-17 Saved views

- Input: `GET/POST /api/views`, `DELETE /api/views/:id` (page orders or fills, a name, filters). At most a fixed number per page per account; unique on `(accountId, page, name)`. Tests: `backend/src/routes/__tests__/views.test.ts`; `frontend/e2e/saved-views.spec.ts`.

### FR-18 Personal API keys

- Input: `POST /api/keys` (needs the password again; at most 5 active; expiry default 90 days, at most 365), `GET /api/keys`, `GET /api/keys/:id/requests`, `DELETE /api/keys/:id`. A key can never manage keys (`backend/src/routes/apiKeys.ts:3`).
- Processing: format `fsk_<8 hex>_<43 base64url>`; only the SHA-256 hash is stored; each key has its own rate limiter and returns `X-RateLimit-Limit`, `-Remaining`, `-Reset`, `Retry-After`; the last 100 requests are logged (`backend/src/services/apiKeys.ts`; `resolveAccount.ts:62-72`).
- Tests: `backend/src/routes/__tests__/apiKeys.test.ts`, `apiKeyScopes.test.ts`; `frontend/e2e/api-keys.spec.ts`.

### FR-19 MCP server

- Seven read-only tools over the same API: `fillscore_score`, `fillscore_orders_summary`, `fillscore_exceptions`, `fillscore_order_replay`, `fillscore_rankings`, `fillscore_venue_comparison`, `fillscore_coverage` (`mcp-server/lib.mjs`; all seven are in the published 0.2.0). https is required except for localhost; redirects are an error so a token is never forwarded; only GET (`lib.mjs:17-38`). Demo mode accepts only `demo-*` ids.
- Tests: `mcp-server/test/lib.test.mjs`, `server.test.mjs`, `app.test.mjs`.

### FR-19a Coverage and gaps statement (F10)

- `GET /api/audit/coverage` (scope `read:score`; a demo id without a token) serves counts over all stored fills of the account: fills imported, first and last UTC time, symbols, fills measured, fills not measured by stored `unmeasuredReason`, fills awaiting measurement, venues stored but not measured, and the exchange history limits that applied. Under 20 measured fills it serves "insufficient data" and no percentage; a demo's per-fill measurement counts are "not computed" (`backend/src/services/coverage.ts`). The same object is shown on Home and Costs, printed in the PDF report and returned by the `fillscore_coverage` MCP tool. It is not in the evidence pack.
- Tests: `backend/src/services/__tests__/coverage.test.ts`; `backend/src/routes/__tests__/coverageRoute.test.ts`; `frontend/app/dashboard/CoveragePanel.test.tsx`; `frontend/e2e/coverage.spec.ts`.

### FR-20 Webhooks

- Input: `POST /api/webhooks` (https URL), `GET /api/webhooks`, `GET /api/webhooks/deliveries`, `DELETE /api/webhooks/:id`, `POST /api/webhooks/:id/test`. At most 5 endpoints per account. Login token only; an API key cannot reach them.
- Processing: events `sync.completed` and `audit.ready` become `webhook` jobs (at most 5 attempts); header `FillScore-Signature: t=<unix>,v1=<hex>`, HMAC-SHA256 over `<t>.<body>`, 300 s tolerance, constant-time compare; the secret `whsec_...` is shown once and stored AES-GCM; SSRF guard: https only, no userinfo, private, loopback, link-local and CGNAT ranges refused, the address is resolved again at delivery, redirects never followed, 5 s deadline for the whole exchange, 64 KiB answer cap (`backend/src/webhooks/`). Deliveries expire after 30 days.
- Tests: `backend/src/webhooks/__tests__/`; `backend/src/routes/__tests__/webhooksRoute.test.ts`; `frontend/e2e/webhooks.spec.ts`.

### FR-21 Broker CSV check

- Input: `POST /ml/csv/check` (Kraken trades CSV, at most 400,000 bytes; 6 per hour, 20 per day per account) and the public sample `POST /api/check/sample` (3 per hour per IP, 200 per day). Processing: each fill is compared with the public print at the same second; nothing is stored (`ml-service/csv_import/`).
- Tests: `ml-service/tests/csv_import/`; `backend/src/routes/__tests__/checkSample.test.ts`; `frontend/e2e/csv-check.spec.ts`, `csv-sample.spec.ts`.

### FR-22 Data export and deletion

- `GET /api/account/export` (10 per 15 min; no key material, no key hashes). `DELETE /api/account` (needs the password, or a recent login for OAuth-only accounts): deletes the account's rows in about 20 collections, then asks ml-service to delete its Council runs and traces (`backend/src/routes/account.ts:167-215`). Not account-keyed and kept: `analytics_daily`, `marketcaches`, `binance_pauses`. Deletion is not one transaction.
- Tests: `backend/src/routes/__tests__/accountRights.test.ts`, `accountJobs.test.ts`.

### FR-23 Public pages

- `/`, `/how-it-works`, `/methodology` (generated from the metric registry), `/evals` (committed result files), `/status`, `/changelog`, `/privacy`, `/terms`, `/demo`, `/share/[userId]` (score card of a demo account), `/docs`, `/docs/{quickstart,api,webhooks,mcp,package}`, `/verify`. Old addresses return permanent 308 redirects (`frontend/legacyRedirects.mjs:17-39`). Tests: `frontend/e2e/evals.spec.ts`, `share-card.spec.ts`, `legacy-redirects.spec.ts`, `how-it-works-grade.spec.ts`, `docs-api.spec.ts`, `quickstart.spec.ts`.

### FR-24 OpenAPI description

- `GET /api/openapi.json` (OpenAPI 3.1, cached 5 min; scopes per operation) and `/docs/api`. Tests: `backend/src/openapi/openapi.test.ts`.

### FR-25 Billing (off)

- `POST /api/billing/checkout` and `/api/billing/webhook` answer 404 while `BILLING_ENABLED` is not `true`. Account deletion does not cancel a Stripe subscription (`SECURITY.md`). Tests: `backend/src/routes/__tests__/billing.test.ts`.

### FR-26 Observability

- Backend: one JSON log line per request with a request id and a hashed account id (`backend/src/observability/requestLog.ts`); Sentry with a scrubber (`scrub.ts`); OpenTelemetry in all three tiers, off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set, with redaction (`otelRedact.ts`). Tests: `backend/src/observability/__tests__/`, `ml-service/tests/test_observability_*.py`, `test_otel.py`.

### FR-27 Product counters

- `POST /api/analytics/event`: an enum of event names, counted per day, no identifiers (`analytics_daily`). 120 per 15 min per IP.

### FR-28 Demo accounts

- Three Binance demos built from real January 2024 public prints with synthetic trader behaviour (`ml-service/demo_v2/`). Read-only: any non-GET with a demo id answers 403 `demo_read_only`. Demo trades are never measured by the service. Their v2.3.0 grades are listed in `docs/HANDOFF.md` and section 5.3; their locked v1 grades are in section 2.2. Tests: `backend/src/routes/__tests__/demoReadOnly.test.ts`, `rebuiltDemo.test.ts`; `frontend/e2e/rebuilt-demo.spec.ts`, `removed-demos.spec.ts`.

### FR-29 Open-source packages

- `fillscore-metrics` 1.0.0 (formulas generated from the service code, drift-tested; `packages/fillscore-metrics/`) and `fillscore-mcp` 0.2.0. Tests: `packages/fillscore-metrics/tests/test_examples.py`; `ml-service/tests/test_metrics_package.py`; `mcp-server/test/`.

### FR-30 Ask the method and my receipts (F01)

- Input: `POST /ml/rag/ask` with `question` (at most 2,000 characters; cleaned to at most 300) and either a demo `userId` (public documents only) or a login token (the account id is read from the verified token only; a non-demo `userId` in the body is 403, no identity is 401).
- Processing (section 6.5): a rule-based refusal of advice and prediction questions comes first and costs no model call; BM25 retrieval over the committed public index (68 chunks, 293 sentences); one selector call that returns `{chunkId, sentenceId, role}`; code drops every id that was not offered and prints the chosen sentences word for word with a citation and the whole cited passage. A signed-in account also gets its own trade notes searched by keyword inside the service (never sent to a model) and sentences code builds about its costliest measured orders (the model sees "order 1", never the order id). One budget unit is taken when the model is first called; with no allowance or no provider the answer is the code-built best match, marked `degraded`.
- Output: `answer`, `sentences[{text, citation}]`, `passages`, `notes` (labelled "your note"), `provenance` (`synthetic-demo` or `real-user`), `refused`, `degraded`, `n_calls`, the prompt and rules versions.
- UI: a card on `/methodology`, a tab on Home's Ask card (`frontend/app/components/ask/AskMethod.tsx`); results on `/evals`.
- Files: `ml-service/rag/`, `ml-service/main.py` (`rag_ask_endpoint`). Tests: `ml-service/tests/test_rag_*.py`; `frontend/app/lib/rag/ragView.test.ts`, `frontend/app/components/ask/AskMethod.test.tsx`, `frontend/app/evals/RagEvals.test.tsx`.

### FR-31 Question to a typed query plan (F03)

- Input: `POST /ml/query/plan` with a `question`, or an edited `plan` (exactly one of the two; both or neither is 422); a demo `userId` or a login token as in FR-30.
- Processing (section 6.6): one model call turns the question into a plan or a refusal as JSON (the model sees only the cleaned question); a validator refuses unknown fields, unknown values, out-of-range values and a time window that ends after now; a pure executor runs a valid plan over at most 5,000 of the account's orders joined to their measurements; a renderer writes the plan in words and as chips. An invalid plan is never executed. An edited plan runs with no model call and no budget unit.
- Output: `plan`, `inWords`, `chips`, `result` (`matched`, `shown`, medians, totals, `unmeasuredSkipped`, `insufficientData`), `reason`, `provenance`.
- UI: the "Find orders" tab of Home's Ask card with removable chips and sort and limit controls (`frontend/app/components/ask/FindOrders.tsx`).
- Files: `ml-service/query_plan/`. Tests: `ml-service/tests/test_query_plan_*.py` (executor figures hand-computed on a 14-order fixture); `frontend/app/lib/queryPlan/planView.test.ts`, `frontend/app/components/ask/FindOrders.test.tsx`.

---

## 5. Measurement and scoring method

### 5.1 Benchmark and quote rule

For a fill at time t the ask proxy is the last buyer-initiated public print strictly before t, the bid proxy the last seller-initiated print strictly before t; each must be at most 5,000 ms old (`ml-service/measure/benchmarks.py:30,53-66`). If both exist and ask >= bid, mid = (ask + bid) / 2 (quality `two_sided`). If only one side is fresh, the last print is used (`last_trade`). Otherwise there is no mid and the fill carries `unmeasuredReason`. Nothing is imputed. The quoted spread is `max(ask - bid, one tick)`.

### 5.2 Per-fill metrics

With D = +1 for a buy and -1 for a sell, all in bps of the mid at t (`ml-service/measure/metrics.py`):

- effective half-spread = D (fill - mid) / mid x 10^4
- realized half-spread(h) = D (fill - mid_{t+h}) / mid_t x 10^4
- price impact(h) = D (mid_{t+h} - mid_t) / mid_t x 10^4
- identity: effective = realized(h) + impact(h), checked per fill and horizon at tolerance 10^-9 (scaled); a failure raises `IdentityError`
- horizons h = 1, 15, 60, 300 s (`ml-service/measure/enrich_fill.py:19`)
- E/Q = effective half-spread / ((quoted spread / 2) / mid x 10^4); `None` if the quote is not two-sided
- fill versus public trades (rule `fill-vs-public/1`): D (fill - m) / m x 10^4 with m the mean of the last buyer-initiated and last seller-initiated print; `None` with a reason when a side is missing (`ml-service/measure/fill_vs_public.py`)
- fee rate: `(standard[liq] + standard[side]) * d + (tax...) + (special...)`, d the BNB discount if enabled and paid in BNB (`ml-service/measure/fees.py:38`; source: Binance commission FAQ cited in the file)

Example check (hand-computed, from the definitions): a buy fills at 100.10 with mid 100.00: effective half-spread = (100.10 - 100.00) / 100.00 x 10^4 = 10 bps. If the mid 60 s later is 100.04, impact(60) = (100.04 - 100.00) / 100.00 x 10^4 = 4 bps and realized(60) = (100.10 - 100.04) / 100.00 x 10^4 = 6 bps; 6 + 4 = 10.

### 5.3 Score v2 (version `v2.3.0`)

- Version file `ml-service/scoring_v2/versions/v2.3.0.json` (sha256 `2a4d6b1ad79a2b7d22aecfe7cae7b0d894db2865a54b4dfae2f8d77cea0f4fa3`), never edited; older files v2.0.0 to v2.2.0 stay reproducible; `tests/scoring_v2/test_version.py` pins each hash.
- Decomposition `implementation_shortfall`. Components with equal weights 1/3: **execution** (per order: mean of the spread score and the impact score), **fees** (per fill: fee paid against the account's best available rate; 100 at or below the best rate, linear to 0 at twice that rate), **unfilled** (per order: `fill_ratio x 100 + (1 - fill_ratio) x S(drift per unit unfilled)`). Timing is information only and not scored (`timingScored: false`).
- Each metric is mapped to 0-100 through anchors `[a10, a50, a90, a99]` by piecewise linear interpolation (100, 75, 40, 0), per symbol and bucket (notional buckets lt1k, 1k-10k, 10k-100k, ge100k; duration buckets lt1s ... ge1h). Anchors come from 90 days of public aggTrades, 2026-08-12 to 2026-11-09, for BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT (360 files with sha256 in `calibrationRefs`).
- Bands: A at 90 and above, B at 75, C at 60, D at 40, else F (`bands`).
- Minimum sample: 20 measured fills (`minFills`, `ml-service/scoring_v2/aggregate.py:17`); below it the grade is `None` with the reason "fewer than 20 measured fills".
- Interval: percentile bootstrap over orders (all fills of a drawn order together), 1,000 draws, level 0.95, seed 20261107 (`ml-service/scoring_v2/bootstrap.py:14-33`).
- Integrity: `integrity = sha256(canonical JSON {scoringVersion, versionFileSha256, trades [{tradeId, metricHash}] sorted, marketDataSha256 sorted unique})`; `GET /api/audit/verify` recomputes it from stored input keys (`integrity.py`, `score.py:236`).
- Demo grades under v2.3.0 as recorded in `docs/HANDOFF.md` (2026-11-14): aggressive 94.35 A, moderate 93.41 A, disciplined 93.68 A. The score does not separate the three synthetic profiles (stated in the same file). Not re-measured in this order.

### 5.4 Order shortfall

For an order with arrival mid A (order creation time, else first fill, basis recorded), fills (p_i, q_i, mid_i), ordered quantity Q and filled quantity F, notional N = Q x A:

- execution = sum D (p_i - A) q_i, split into spread = sum D (p_i - mid_i) q_i and impact/timing = sum D (mid_i - A) q_i
- opportunity = D (end mid - A) (Q - F); `None` for the first-fill arrival basis
- fees = sum of `feeUsd` (only pairs quoted in USDT, USDC or FDUSD)
- total = execution + opportunity + fees; each as bps of N; both identities are checked at run time
- end of an order: filled time; for cancelled, expired or rejected orders `updatedAt`; for open orders creation + 1 h (labelled)

(`ml-service/measure/orders.py:56`; `service.py:227-332`.) Delay cost is always `None` (no decision timestamp is available).

### 5.5 Expected cost (version `ec1.0.0`)

Model: expected = s/2 + Y x sigma x sqrt(Q / V), with s the half-spread parameter of the symbol, Y fitted, sigma the realised volatility of the previous hour in bps, Q the order quantity, V the previous hour's volume (`ml-service/expected_cost/impact.py:48-66`). Applies to MARKET orders of calibrated symbols with a size inside the fitted range; no extrapolation.

What it was fitted on: Binance public aggTrades, BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT, **31 days, 2024-01-01 to 2024-01-31**. The unit is a taker event; the day split is 16 days fit, 8 calibration, 7 test; alpha 0.1; the first hour of each UTC day is dropped (`ml-service/expected_cost/calibrate.py:25-31`, `versions/ec1.0.0.json`). Fitted values, from the file: Y = 0.0965 (BNB), 0.3968 (BTC), 0.3633 (ETH), 0.3894 (SOL). Intervals: split conformal with `q` the `ceil((n+1)(1-alpha))`-th smallest absolute residual, per notional bucket, at least 200 calibration events per bucket, else no interval. Test coverage in the file ranges from 0.894 (BTC, 100k and above) to 0.948 (BNB, 100k and above) against a 0.90 target. The account aggregate needs 20 usable market orders and bootstraps with 2,000 resamples (seed 20240101).

Stated limit: these are market events from one month, not user orders. A user's expected cost is therefore a reference, not a forecast.

### 5.6 v1 versus v2

| | v1 | v2 |
|---|---|---|
| Code | `backend/src/scoring/` (frozen) | `ml-service/scoring_v2/` |
| Benchmark | 5-minute VWAP, an arrival proxy of one minute, a high-low spread heuristic | aggressor-side public prints before the fill |
| Components | slippage, fee, timing, exchange (35/25/25/15) | execution, fees, unfilled (equal) |
| Uncertainty | none | bootstrap interval; "insufficient data" under 20 fills |
| Integrity | none | version file hash and verify route |
| Applies to | locked demo grades; legacy audits | real accounts; rebuilt demos |

---

## 6. The AI subsystem

### 6.1 Contract

A model may label, argue and explain. It may not write a digit that code did not supply. Mechanisms, in order of use (`ml-service/agents/`):

1. Packets: deterministic code builds the evidence packets (fees, risk, liquidity, alpha).
2. Placeholder grounding: model text uses `{{namespace.key}}`; `render.py` fills values and formats by key suffix (`_usd`, `_bps`, `_count`, `_score`). `grounded_call.py`: check, one regeneration with feedback, then removal of any sentence that still carries an unbacked number.
3. Claim rules (`claims.py`, version 1.4.0): refuse advice terms, causal terms, counterfactual wording without a verified effect, unbacked evaluative adjectives.
4. Counterfactual verifier (`counterfactual.py`, `verification.py`): replays the user's own trades; an effect without a computed value is rejected.
5. Acceptance (`acceptance.py`): a run is not accepted if degraded, if a call failed, if a default object was used, or if a fallback text appears.

### 6.2 Council (Deep) and Quick

- Deep: LangGraph `StateGraph` (`council.py:316-324`): four specialists in parallel (liquidity, alpha, risk, fees), a two-round prosecution and defence debate (4 calls), one synthesis call: 4 + 4 + 1 = 9 calls (`expected_calls()` at `council.py:132`). Once a step fails the later model steps are skipped and the run is marked degraded with no overall rating.
- Quick: one model call with its own prompt (`single_call.py`) through the same grounding, gate and claim check. The API default without a mode is Deep; the dashboard default is Quick.
- Versions: prompt 1.8.0, single prompt 1.2.0, claim rules 1.4.0, metrics 1.4.0 (`ml-service/config/versions.py`).
- Router: `ml-service/config/llm_routes.yaml`: Groq models `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` (900 requests and 180,000 tokens a day each) and Gemini `gemini-3.8-flash`, `gemini-3.5-flash-lite`; per-role order and per-model pacing; per-model daily usage in Mongo `llm_usage`.
- Budget: Deep costs 9 units, Quick 1, Ask 2; 3 runs per account per hour; 8 Council runs a day (`COUNCIL_DAILY_RUN_CAP`); in memory, lost on restart (`config/budget.py`).
- Cache: a non-degraded run with equal packet hashes, versions, route config and mode, newer than 7 days, is reused (`persistence.find_cached_run`).
- Demo accounts serve a stored recorded run (or a committed fixture in `ml-service/demo_runs/`) only when its packet hashes equal the current demo data and its text states no cause.

### 6.3 Ask with typed claims

Flow (`ask.py`, `ask_service.py`): the question is cleaned (identifiers and secrets redacted, at most 300 characters) -> a planner call picks at most three tools from an allow-list (`score`, `costs`, `costliest`, `cost_vs_expected`) -> code runs the tools over the latest `scores_v2` and up to 5,000 `order_measurements` -> an answerer call returns up to three **typed claims**. The nine claim types are `SCORE_GRADE`, `SCORE_RANGE`, `COST_TOTAL`, `COST_MEDIAN`, `COST_EXECUTION_MEDIAN`, `FEES_TOTAL`, `COSTLIEST_ORDER`, `EXPECTED_COMPARE`, `EXPECTED_INTERVAL` (`ask_claims.py`). Each type is a code-owned past-tense template with slots of a declared unit and an exact-id pattern; the model picks the type and slot ids and never writes the value. Order ids are shown to the model as "order 1..5" and mapped back by code. Any validation failure produces a code-built answer marked `degraded`. Limits: 600 characters, 3 sentences, a fixed refusal text for anything outside the tools. Demo accounts are refused.

### 6.5 Ask the method (F01)

Corpus: ten public sources (`ml-service/rag/corpus.py`: the methodology JSON, the measurement methodology, the scoring-version files, the expected-cost version, the changelog and product notes, `CHANGELOG.md`, `docs/AI_ARCHITECTURE.md`, `docs/EVALUATION.md`, and the two docs pages). A sentence with advice, counterfactual or prediction wording is left out at build time and counted. The index `ml-service/rag/public_index.json` is rebuilt byte for byte by `python -m rag.build_index --check`. Retrieval is BM25 only: the embedding model `minishlab/potion-base-8M` through `model2vec` 0.13.0 was measured and not shipped (the service after `import main` 160.7 MB, with the index 161.6 MB, with the model 245.6 MB, against Render's free 512 MB; on the same 38 questions vectors did not beat BM25 alone: `ml-service/evals/results/rag_memory.json`). Tenant scope: the note query names the account id of the verified token, and the note index drops any row of another account again (`rag/notes.py`; `tests/test_rag_notes.py`, `test_rag_answer.py`). The prompt and rules versions are `RAG_PROMPT_VERSION` and `RAG_RULES_VERSION` (1.0.0), gated by `evals.check_versions`.

### 6.6 Query plan (F03)

The plan schema is closed (`ml-service/query_plan/schema.py`, `extra="forbid"`): symbol, side, order type, status, size bucket, a UTC hour range (no wrap past midnight), a cost threshold against the median or a fixed number of bps, a time window, a sort and a limit of at most 200. The model's reply is a plan or a refusal (`field_not_available`, `forward_looking`, `advice`, `not_about_orders`, `not_expressible`). The executor's median is over the measured orders that match the other filters; an order with no measurement is skipped and counted, never read as 0; a missing population reads "insufficient data". Versions `QUERY_PLAN_PROMPT_VERSION` and `QUERY_PLAN_RULES_VERSION` (1.0.0).

### 6.4 Evaluations and results (committed, offline-reproducible)

| Eval | What it measures | Result (source file) |
|---|---|---|
| Offline invariants | six invariants per recorded run, no model call | 36 recordings (18 Council, 18 single): gated violations 0 in both arms; `evidence_cited` missed 18 of 18 in both arms, because the recordings predate the renderer fix (`ml-service/evals/results/invariants.json`, dated 2026-11-22) |
| Placeholder compliance | who wrote the text that reached the user | 39 runs counted; Council synthesis: written 2 of 20 (10.0%), regenerated 15 (75.0%), code fallback 3 (15.0%) (`placeholder_compliance.json`) |
| Ablation, golden set v3 | Council against one call, from recordings only | invariants 45 of 54 (83.3%) in both arms; Council 14.7 calls and 98.3 s per run, single 2.7 calls and 11.9 s; claim rules 1.2.0 flagged 6 of 9 Council runs and 2 of 9 single runs (`ml-service/evals/ablation_results_v3.md`) |
| Ask, typed claims against free text | 12 questions on `demo-moderate` | typed claims: 12 written, 0 degraded; free text: 5 written, 7 degraded; 48 of 60 live calls used (`ask_typed_claims.json`, dated 2026-11-23, answers made under claim rules 1.0.0, current 1.1.0) |
| Ask the method, retrieval | recall and mean reciprocal rank of BM25 on 38 hand-written questions with gold chunk ids, offline | recall@5 0.974, MRR 0.814, recall@1 0.711 (`rag_retrieval.json`, computed again on 2026-12-25 after the MCP page changed; 0.947 and 0.809 on 2026-12-17; a tokenizer fix after the first run moved recall@5 from 0.921 and MRR from 0.763). On 15 held-out questions, committed before retrieval was run on them (2026-12-17): recall@5 0.800, MRR 0.767, recall@1 0.733 |
| Ask the method, recorded live run | answer rate, refusals, faithfulness, a model relevance judge, 25 live calls | 15 of 16 in-scope answered; 12 of 12 out-of-scope not answered (9 refused by rule before any call); 32 of 32 shown sentences verbatim in the index; judge 14 of 15 "answers" (`rag_answers.json`, dated 2026-12-17) |
| Query plan, recorded live run | validity and exact match of the planner's plans against 32 gold plans or refusals; 32 live calls (2026-12-17, rules and prompt 1.1.0) | 32 of 32 questions run: valid 32 of 32, exact 31 of 32 (the miss is a refusal with a neighbouring reason), 7 of 7 refusal questions refused. In-sample: the 1.1.0 prompt and rules were written after reading the 1.0.0 replies to the same questions (1.0.0: valid 2 of 11 run) (`query_plan.json`) |

Gates: `python -m evals.check_versions` fails unless the committed results name each current prompt and rule version; `python -m evals.export_results --check` and `evals/ablation.py --check` regenerate the files byte for byte. The ablation is n = 3 synthetic users (`docs/EVALUATION.md`).

---

## 7. Data model

All collections are in MongoDB database `fillscore`. Field names are camelCase. Source: `backend/src/models/`, `shared/fieldRegistry.json` (one owner file per persisted field of the registered models).

| Collection | Key fields | Indexes and lifetime |
|---|---|---|
| `users` | email, passwordHash, authProviders, plan, stripeCustomerId, emailVerified | unique email; unique provider id |
| `refreshtokens`, `passwordresettokens`, `emailverificationtokens`, `oauthcodes` | token hash, userId, expiresAt | unique hash; TTL on `expiresAt` |
| `api_keys` | userId, prefix, keyHash, scopes, expiresAt, revokedAt, requestLog (last 100) | unique `keyHash` |
| `exchangeconnections` | accountId, exchange, encrypted key, secret, passphrase, status, lookbackDays | unique `(accountId, exchange)` |
| `trades` | userId, accountId, `dataSource`, exchange, symbol, tradeId, orderId, side, executionPrice, quantity, fee, feeAsset, `feeUsd`, `executedAt` (Date), measurement, note | unique `(userId, exchange, symbol, tradeId)`; `(accountId, executedAt -1, _id -1)`; `(accountId, orderId)` |
| `orders` | accountId, exchange, symbol, orderId, side, type, status, origQty, executedQty, createdAt, updatedAt, `dataSource` | unique `(accountId, exchange, symbol, orderId)` |
| `order_measurements` | per order measured costs and expected cost (owner `ml-service/measure/service.py`) | unique `(accountId, exchange, symbol, orderId)` |
| `order_aggregates`, `order_aggregate_meta`, `order_aggregate_dirty` | per-day buckets, build id, dirty marks | unique `(accountId, buildId, day, part)`; `accountId`; `(accountId, day)` |
| `scores_v2` | accountId, grade, components, band, integrity, versions | none declared |
| `audits`, `audithistories` | v1 audit summary and snapshots | unique `accountId`; `(accountId, snapshotAt)` |
| `fee_snapshots`, `exception_reviews`, `saved_views`, `usage_counters` | per account | unique keys as in the models |
| `jobs` | accountId, type sync|review|webhook, state, attempts, lease, events (at most 200), result | unique `(accountId, type, idempotencyKey)`; unique partial slot while leased; TTL on `finishedAt`, 30 days |
| `syncjobs` | one lock per account | unique `accountId` |
| `webhook_endpoints`, `webhook_deliveries` | url, encrypted secret, events; delivery log | deliveries unique `(endpointId, eventId)`, TTL 30 days on `createdAt` |
| `analytics_daily` | day, event, count | unique `(day, event)` |
| `marketcaches` | key, data | TTL 24 h |
| `binance_pauses` | host-keyed pause record | none; survives restart |
| `council_runs`, `council_traces`, `llm_usage` (ml-service) | runs (`created_at` is an ISO-8601 string), agent traces, per-model daily use | see `ml-service/agents/persistence.py` |

Retention: tokens and codes at expiry; jobs and deliveries 30 days; market cache 24 h. Trades, orders, scores and audits have no TTL and leave only when the account is deleted (FR-22). Jobs finished before the TTL change have no `finishedAt` and do not expire (`docs/PROGRESS.md`, F2).

Provenance: `dataSource` is `synthetic-demo` or `real-user`, enforced by an immutable enum on `Trade`, `Order` and `Audit`.

---

## 8. External interfaces

### 8.1 REST and OpenAPI

81 distinct method-and-path pairs are served: 28 public by design and 53 that refuse a request with no token (counted 2026-12-17 from `backend/src/routes/__tests__/routeAuthMatrix.test.ts`). The table is test-enforced against `ARCHITECTURE.md` (`backend/src/__tests__/architectureDocs.test.ts`). `GET /api/openapi.json` describes the public API in OpenAPI 3.1 with scopes. Authentication: `Authorization: Bearer <access JWT>` or `Bearer fsk_...`; demo reads use `?userId=demo-*` on GET. API keys are limited to GET and HEAD and to their scopes. Rate limits (all per IP, in memory, `backend/src/middleware/security.ts`): global 600 per 15 min; audit reads 300 per 15 min; audit run 10 per 15 min; auth 15 per 15 min; availability 20 per 15 min; route-specific limits are in FR-01 to FR-27.

### 8.2 MCP

Section FR-19. Environment: `FILLSCORE_API_URL`, `FILLSCORE_API_KEY` (or `FILLSCORE_TOKEN`, or `FILLSCORE_DEMO_USER`). Runbook: `docs/runbooks/MCP_CLIENT.md`.

### 8.3 Webhooks

Section FR-20. Verification example for receivers: `frontend/app/docs/webhooks/` and `/docs/webhooks`.

### 8.4 Published packages

| Package | Registry | Version | Evidence (read 2026-12-15) |
|---|---|---|---|
| `fillscore-metrics` | PyPI | 1.0.0 | `https://pypi.org/pypi/fillscore-metrics/json`, upload time 2026-12-05 |
| `fillscore-mcp` | npm | 0.2.0 | `npm view fillscore-mcp version` (read 2026-12-25); `bin` is `server.mjs` |

Git tag `v1.0.0` marks the product release (`git tag`).

---

## 9. Non-functional requirements (measured values only)

### 9.1 Performance

All values are from `docs/PERFORMANCE.md`: one laptop (Intel Core i5-1235U, 12 GiB, WSL2), the load tool, the server and MongoDB on the same machine, a production build, one account with 40,000 orders and 100,000 fills, one run each. They compare routes with their earlier version. They are **not** a production capacity figure.

| Route (20 s runs, 10 connections) | Before | After |
|---|---|---|
| fills page 1 | 2.1 req/s, p50 4,206 ms | 29.9 req/s, p50 326 ms |
| orders-summary, month window | 0.1 req/s, p50 16,082 ms | 2.3 req/s, p50 3,987 ms (this table), and 115 req/s once the order aggregates are used (`docs/PROGRESS.md`, order of 2026-12-05, A3) |

At 50 and 100 connections the whole-history summary killed the process before the aggregates; afterwards it stayed alive. Hosted-service performance and Atlas behaviour: not measured. Frontend: LCP missed its targets at the last recorded measurement (2.87, 2.87, 3.17, 4.10 s against 2.5, 2.5, 3.0, 3.0; `docs/HANDOFF.md`, 2026-11-26); not re-measured here.

### 9.2 Security controls

- Authentication: bcrypt, short access tokens, hashed refresh tokens, OAuth state nonce, one-time exchange codes, login throttles.
- Authorization: the account id comes only from a verified token or an allow-listed demo slug; any other `userId` is 403 (`resolveAccount.ts:46-49`). Tests: `crossUserMatrix.test.ts`, `isolation.test.ts`, per-resource tests in section 4.
- Secrets: AES-256-GCM with a per-field AAD (`backend/src/utils/encryption.ts`); no key in a response or a log; Sentry and OTLP scrubbers.
- Network: CORS to an explicit origin list with credentials; helmet CSP on the API; the frontend sets `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy, and **no** `script-src` (`frontend/next.config.mjs:17-28`).
- Egress: exchange host allow-list; webhook SSRF guard.
- Supply chain: a CI audit gate for npm and pip (`scripts/audit_gate.py`), gitleaks over history, actions pinned by commit SHA (`SECURITY.md`).
- Findings and fixes of this order: `docs/AUDIT-2026-12.md`.

### 9.3 Privacy

Account export and erasure (FR-22); analytics counters carry no identifiers; request logs carry a hashed account id; Council text receives numeric packets only, trade notes are never sent to a model (`SECURITY.md`); the Ask question is redacted before it is sent.

### 9.4 Accessibility

The last committed audit (`docs/design/v5/AUDIT.md`, "Totals (200 states)", 20 pages x 5 viewports x light and dark, run on the design prototype) found axe color-contrast nodes 0 and axe serious or critical 0; it also found 3,670 visible text nodes under 12 px, 1,184 letter-spaced uppercase runs and 588 phone tap targets under 44 px. These totals are from the prototype stage. An audit5 run on the current build: not verified here (`docs/milestones/M8.md` says it was not re-run after the build).

### 9.5 Reliability

Background work is a Mongo job queue with leases, retry backoff (30 s doubling to 15 min, three attempts by default), idempotency keys and fenced completion (`backend/src/jobs/queue.ts`). A dead sync frees its lock at once. The measurement outbox retries pending fills. Binance 418 and 429 pauses are stored and honoured after restart. Known gap: a hung but alive worker can lose its lease and overlap a new sync; late results are dropped by `syncId` (`ARCHITECTURE.md`).

### 9.6 Observability

Request id and one JSON line per request, Sentry in three tiers, optional OpenTelemetry in three tiers, Langfuse tracing for AI runs, a public `/status` page, health routes `/health`, `/ready`, `/version`.

---

## 10. Verification

### 10.1 Test suites (measured 2026-12-17, after Part B; fillscore-metrics 2026-12-15, not re-run in Part A or B)

| Suite | Command | Result |
|---|---|---|
| backend | `cd backend && npm test -- --no-file-parallelism` (+ `npx tsc --noEmit`, exit 0) | `Test Files 199 passed (199)`, `Tests 1886 passed (1886)` |
| frontend | `cd frontend && npx vitest run` (+ `tsc --noEmit --incremental false` exit 0, lint `27 problems (0 errors, 27 warnings)`, `npm run build` exit 0) | `Test Files 131 passed (131)`, `Tests 1284 passed (1284)` |
| ml-service | `cd ml-service && ... .venv/bin/pytest -p no:cacheprovider` (`.claude/rules/ml-service.md`) | `2260 passed, 10 deselected, 2 warnings`; one test (`test_result_files_written_by_their_own_commands_are_not_stray`) was added after that run and its file passed (`11 passed`) |
| mcp-server | `cd mcp-server && node --test` | `tests 26, pass 26, fail 0` |
| fillscore-metrics | `cd packages/fillscore-metrics && python3 -m pytest -q -p no:cacheprovider` | `7 passed` |
| end to end | `cd frontend && npx playwright test` | the full run's summary line is in `docs/PROGRESS.md` (top entry, A6) |
| guard hook | `bash .claude/hooks/test_guard.sh` | `guard table: 214 passed, 0 failed` |

Gates run in the same pass (`docs/PROGRESS.md`, B8): dependency audit gates `ok (0 failing, 1 noted)` for the backend (the allowlisted `glob` entry), `ok (0 failing, 0 noted)` for the frontend, mcp-server and the pip lock; `python -m evals.check_versions`, `export_results --check`, `evals/ablation.py --check`, `python -m evals.rag_retrieval --check`, `python -m evals.rag_answers --check`, `python -m evals.query_plan_eval --check` and `python -m rag.build_index --check` exit 0; gitleaks over history `no leaks found`. First Load JS (gzip kB, `frontend/scripts/first-load-js.mjs`): Home `/app/(shell)` 320.6 (314.2 on 2026-12-05, +6.4 for the two new tabs), `/methodology` 242.7, `/evals` 233.1.
Final counts after this order's changes are in `docs/PROGRESS.md` (top entry).

### 10.2 CI jobs (`.github/workflows/ci.yml`)

`secrets` (gitleaks 8.30.1 over history), `backend` (audit gate, `tsc --noEmit`, vitest), `frontend` (audit gate, `tsc`, lint, vitest, build), `mcp` (tests, audit gate), `ml-service` (pip audit gate, pytest without integration tests), `eval` (`run_offline.py`, `export_results --check`, `check_versions`), `e2e` (Playwright on chromium).

### 10.3 Eval gates

Section 6.4. A change to a prompt, a single prompt, a claim rule version or the Ask versions fails CI until a result file records the new version.

---

## 11. Known limitations and open issues

1. **No real user has been scored.** All measured accounts are demos. `ml-service/scripts/validate_real_account.py` and `docs/launch/REAL_ACCOUNT_RUNBOOK.md` exist for the first real account (`docs/HANDOFF.md`).
2. **Demo behaviour is synthetic.** Prices are real January 2024 Binance prints; the traders are generated. The three synthetic profiles are not separated by the v2.3.0 score (`docs/HANDOFF.md`).
3. **One month of fit data for expected cost** (2024-01-01 to 2024-01-31, four symbols); the score anchors use 90 days (2026-08-12 to 2026-11-09).
4. **Bybit and OKX are not measured** (the service stores a reason, `service.py` `VENUE_REASON`), and their key checks were not exercised against live keys (`SECURITY.md`).
5. **Binance IP bans on shared hosting.** Render's outbound addresses are shared; a 418 pause is stored and honoured, but a shared address can still be banned for reasons outside this service (`docs/research/LOG.md` section AN; `backend/src/services/binanceGovernor.ts`).
6. **Benchmarks are laptop-only**, one run each, with no spread measured (`docs/PERFORMANCE.md`).
7. **Single-instance assumptions.** Rate limiters, the AI run budget and stream state are in process memory; a restart resets them.
8. **Master-key rotation is on next use only** (no all-at-once command, and webhook secrets are re-encrypted only when the endpoint is re-created); unverified email addresses are not blocked from any route; account deletion is not one transaction (section 4, FR-03, FR-01, FR-22).
9. **The ablation is n = 3 synthetic users** and the `evidence_cited` measure fails on every recording made before the renderer fix (`ml-service/evals/results/invariants.json`).
10. **Frontend CSP has no `script-src`** (Next.js inlines scripts); LCP targets were missed at the last measurement (section 9).
11. **WebKit was never run**; Atlas index builds and the aggregate rebuild are the owner's steps (`docs/PROGRESS.md`, Waiting for Deepanshu).
12. The saved-views end-to-end flake (F3) did not reproduce and its cause is unknown (`docs/PROGRESS.md`, F3 BLOCKED).
13. **The query planner has no held-out evaluation.** Its recorded result (32 of 32 valid, 31 of 32 exact under rules and prompt 1.1.0) is on the same 32 questions whose 1.0.0 replies (2 of 11 valid, under a strict flat reply format) were read to write the fix. It shows the fix worked on those questions; it is not a rate for new ones.
14. **Ask the method answers from documents word for word,** so a stale document gives a stale answer (one was found and fixed on 2026-12-17: the package page said `fillscore-metrics` was not published). Retrieval is BM25 only (vectors measured and not shipped, section 6.5); a question that shares no word with its answer misses. The live run covered 16 of 38 in-scope questions and its relevance judge is a model of the same provider family.
15. **The dependency audit gate now fails on every severity and covers development dependencies and every manifest** (`scripts/audit_gate.py`); one entry is allowlisted until 2027-03-15: `glob` 7.2.3 through `ts-node-dev` (`SECURITY.md`, `security/audit-allowlist.json`).
16. The design lab's v3 pages stay in the source tree and answer 404 in production; an end-to-end check lists every one of them (`frontend/e2e/design-lab-guard.spec.ts`).

---

## 12. Traceability: requirement to code and tests

| FR | Primary code | Primary tests |
|---|---|---|
| FR-01 | `backend/src/routes/auth.ts`, `services/authService.ts` | `routes/__tests__/auth.test.ts`, `loginThrottle.test.ts` |
| FR-02 | `backend/src/middleware/csrf.ts`, `utils/cookieConfig.ts` | `middleware/__tests__/`, `auth.test.ts` |
| FR-03 | `backend/src/routes/onboarding.ts`, `services/keyValidation.ts` | `services/__tests__/keyValidation*.test.ts` |
| FR-04 | `backend/src/routes/onboarding.ts` | `routes/__tests__/onboarding.test.ts` |
| FR-05 | `backend/src/services/SyncJobService.ts`, `resyncScheduler.ts`, `jobs/` | `services/__tests__/SyncJobService.test.ts`, `jobs/__tests__/` |
| FR-06 | `ml-service/measure/service.py` | `ml-service/tests/measure/` |
| FR-07 | `backend/src/scoring/` | `scoring/__tests__/gradeInvariance.test.ts` |
| FR-08 | `ml-service/scoring_v2/` | `ml-service/tests/scoring_v2/` |
| FR-09 | `ml-service/expected_cost/` | `ml-service/tests/expected_cost/` |
| FR-10 | `backend/src/services/orderAggregates/` | `services/orderAggregates/__tests__/` |
| FR-11 | `backend/src/routes/audit.ts` | `routes/__tests__/ledgerPaging.test.ts`, `tradesCursor.test.ts` |
| FR-12 | `backend/src/routes/explain.ts` | `routes/__tests__/explain.test.ts` |
| FR-13 | `backend/src/routes/audit.ts` (report) | `routes/__tests__/downloads.test.ts` |
| FR-14 | `backend/src/routes/evidence.ts`, `services/evidencePack.ts` | `services/__tests__/evidencePack.test.ts` |
| FR-15 | `ml-service/agents/council.py`, `single_call.py`, `backend/src/routes/jobs.ts` | `ml-service/tests/test_council*.py`, `routes/__tests__/jobsRoute.test.ts` |
| FR-16 | `ml-service/agents/ask*.py` | `ml-service/tests/test_ask*.py` |
| FR-17 | `backend/src/routes/views.ts` | `routes/__tests__/views.test.ts` |
| FR-18 | `backend/src/routes/apiKeys.ts`, `services/apiKeys.ts` | `routes/__tests__/apiKeys.test.ts` |
| FR-19 | `mcp-server/lib.mjs`, `server.mjs` | `mcp-server/test/` |
| FR-19a | `backend/src/services/coverage.ts`, `routes/audit.ts` (coverage) | `services/__tests__/coverage.test.ts`, `routes/__tests__/coverageRoute.test.ts`, `frontend/e2e/coverage.spec.ts` |
| FR-20 | `backend/src/webhooks/`, `routes/webhooks.ts` | `webhooks/__tests__/`, `routes/__tests__/webhooksRoute.test.ts` |
| FR-21 | `ml-service/csv_import/`, `backend/src/routes/checkSample.ts` | `ml-service/tests/csv_import/` |
| FR-22 | `backend/src/routes/account.ts` | `routes/__tests__/accountRights.test.ts` |
| FR-23 | `frontend/app/` | `frontend/e2e/` |
| FR-24 | `backend/src/openapi/` | `openapi/openapi.test.ts` |
| FR-25 | `backend/src/routes/billing.ts` | `routes/__tests__/billing.test.ts` |
| FR-26 | `backend/src/observability/` | `observability/__tests__/` |
| FR-27 | `backend/src/routes/analytics.ts` | `routes/__tests__/analytics.test.ts` |
| FR-28 | `ml-service/demo_v2/` | `routes/__tests__/demoReadOnly.test.ts`, `rebuiltDemo.test.ts` |
| FR-29 | `packages/fillscore-metrics/`, `mcp-server/` | `packages/fillscore-metrics/tests/`, `mcp-server/test/` |
| FR-30 | `ml-service/rag/`, `frontend/app/components/ask/AskMethod.tsx` | `ml-service/tests/test_rag_*.py`, `frontend/app/components/ask/AskMethod.test.tsx` |
| FR-31 | `ml-service/query_plan/`, `frontend/app/components/ask/FindOrders.tsx` | `ml-service/tests/test_query_plan_*.py`, `frontend/app/components/ask/FindOrders.test.tsx` |

Route-level access control for every route: `backend/src/routes/__tests__/routeAuthMatrix.test.ts` (added by the audit of this order).
