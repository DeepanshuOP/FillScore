# Changelog

All notable changes. FillScore grades past execution quality; entries describe what the product now does, with the commands that show it.
The product's own dated history is on the site at `/changelog`; the per-milestone record is in `docs/milestones/` and `docs/PROGRESS.md`.

## Unreleased (after 1.0.0, local commits of 2026-12-15)

### Background jobs
- A background AI review sends its job id as `chargeKey` on every attempt, and the ml-service charges one key once per account: a review job
  that fails twice and then succeeds costs one Deep audit (9 units), not three (27) (`ml-service/tests/test_review_charge_once.py`,
  `backend/src/jobs/__tests__/reviewCharge.test.ts`).
- A finished job carries `finishedAt` and is deleted 30 days later by a TTL index; webhook delivery records expire 30 days after they were
  created. A sync job that ends dead releases the account's sync lock at once (`failed: lease_expired`) instead of after the lock's 15-minute
  lease (`backend/src/jobs/__tests__/retention.test.ts`). The indexes build on the first start after a deploy. Jobs that finished before
  this change carry no `finishedAt`, so this index never deletes them.

### Tooling
- `npm run aggregates:rebuild -- --help` explains where the database address comes from: `MONGODB_URI` through the backend's environment loader
  (`src/config/env.ts`), never the command line. An address typed as an argument is refused and not repeated in the error.
- Frontend: `minimatch` 11.0.13 (low-severity GHSA-3924-r96c-gp9w), without `npm audit fix --force`.

## 1.0.0 (2026-12-05)

### Developer platform
- OpenAPI 3.1 description of every route at `GET /api/openapi.json` and an interactive reference at `/docs/api` (Scalar, loaded only on that page).
  A backend test fails if a route the app serves is missing from the description, or the description names a route the app does not serve
  (`backend/src/openapi/openapi.test.ts`).
- API keys carry scopes: `read:orders`, `read:fills`, `read:score`, `read:reports`, enforced on the server. A key with no scopes keeps exactly
  the six routes of the MCP server. Answers to keyed requests carry `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`; each key
  keeps a log of its last 100 requests, shown under it in Settings and at `GET /api/keys/:id/requests`.
- `/docs/quickstart` with curl, TypeScript and Python programs; the shown files are the ones an end-to-end test runs against a local server.

### Performance
- Compound indexes for the hot read routes, keyset (`cursor`) pages on `GET /api/audit/trades`, optional `limit` and `cursor` on
  `GET /api/audit/orders-ledger`, windowed reads for the order summary, ledger and cost-by-day, and the coverage count done in the database.
  Measured before and after on one machine in `docs/PERFORMANCE.md` (fills pages 12 to 24 times the requests per second at 10 and 50 connections;
  the whole-history summary and ledger routes did not change and are stated as the limit).
- `backend/perf/`: a seed that refuses any non-local MongoDB address, a benchmark harness and an explain script.

### Packaging
- `scripts/release_check.sh`: builds `fillscore-metrics` (wheel and sdist), installs each into a clean venv and runs its tests; packs `fillscore-mcp`,
  installs the tarball and answers `initialize`. Publishing commands: `docs/RELEASE.md`.
- Versions: the product and `fillscore-metrics` are 1.0.0; the MCP server package `fillscore-mcp` is versioned separately and starts at
  0.1.0. Neither package is published yet.

### Interface
- Screens checked at 1440 and 390 px with orders in the demo data; period picker, saved views, onboarding checklist, Usage, Status and the share card
  were fixed where they broke (`docs/design/v5/built/release/`).

### Unchanged
- Scoring v1 and its locked demo grades. No LLM-emitted number is shown. Exchange keys remain read-only and encrypted.
