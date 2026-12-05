# Changelog

All notable changes. FillScore grades past execution quality; entries describe what the product now does, with the commands that show it.
The product's own dated history is on the site at `/changelog`; the per-milestone record is in `docs/milestones/` and `docs/PROGRESS.md`.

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

### Interface
- Screens checked at 1440 and 390 px with orders in the demo data; period picker, saved views, onboarding checklist, Usage, Status and the share card
  were fixed where they broke (`docs/design/v5/built/release/`).

### Unchanged
- Scoring v1 and its locked demo grades. No LLM-emitted number is shown. Exchange keys remain read-only and encrypted.
