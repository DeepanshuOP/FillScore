# Security Policy

FillScore handles read-only exchange API keys and trade history, so security reports are welcome and
taken seriously.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private reporting instead:
open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found,
how to reproduce it, and what an attacker could do with it.

We will acknowledge a report as soon as we can, keep you updated while we investigate, and credit you
in the fix unless you prefer not to be named. Please give us a reasonable chance to ship a fix before
you disclose details publicly, and do not access, change, or delete data that is not yours while
testing.

## What is in scope

The backend (`backend/`), the ml-service (`ml-service/`), the frontend (`frontend/`), and the
deployment files in this repository. Findings in third-party services we depend on belong with those
providers.

## Threat model

### What we protect, and how

| Asset | Threat | What is implemented |
|---|---|---|
| Exchange API keys, secrets, OKX passphrases | Database leak, over-privileged keys | Stored only as AES-256-GCM payloads. A key is accepted only if the exchange itself reports it is read-only (Binance `apiRestrictions`, Bybit `query-api`, OKX `account/config`); keys with trading or withdrawal rights are refused and never stored. |
| Sessions | Token theft, replay, CSRF | 15 minute access tokens; refresh tokens in HTTP-only cookies, stored as SHA-256 hashes, rotated on use with family revocation on reuse; `Origin` check on refresh, logout and OAuth exchange. |
| OAuth sign-in | Token leakage through URLs, account takeover | No token is ever placed in a URL; the callback hands over a 30 second single-use code. Providers must report a verified email, and an unverified local password is discarded when a provider claims the same address. |
| Per-user data | Cross-tenant reads | Identity comes only from the JWT or a personal API key, never from a request parameter. The sole request parameter that selects an account is one of the three public `demo-*` slugs. Every query is scoped by `accountId`. |
| Personal API keys (MCP server) | Leaked or over-broad key | Read-only: GET and HEAD only, limited to the routes of the scopes chosen when the key was made (a key with no scopes: the six MCP routes only), SHA-256 hash stored (the key is shown once), expiring (90 days by default), revocable, 5 per user, rate-limited per key, revoked on a password reset and deleted with the account; creating one asks for the password again; a key never reaches the routes that read a login token (ADR-0016). |
| Evidence packs | A pack edited after signing | Ed25519 signature over a manifest of every file with its SHA-256; checked in the browser (nothing uploaded) or offline; "valid" only against a key the user trusts. |
| Account data | Data left behind after erasure | `DELETE /api/account/` removes the account's trades, audits, orders, measurements, v2 scores, review states, commission snapshots, keys and sessions, and asks the ml-service to remove its Council runs and traces. `GET /api/account/export` returns the same data (hashes of keys never leave the server). |
| Error and log content | Secrets in logs | A body that does not parse is a 400, and errors are logged by name and code only, never as objects that may hold request data; Sentry scrubs bodies, headers, cookies and query strings on all three tiers. |
| File downloads | Bearer tokens cannot be sent by `window.open` | One-minute, single-purpose link tokens signed with a key derived from (not equal to) the access secret. |
| Council output | Invented numbers, leaked errors | Language models receive aggregate, de-identified packet statistics (no identifiers, keys or notes). Numbers reach users only via a deterministic renderer; stray numerals are regenerated, then redacted; claimed effects are recomputed by replaying the user's trades. Errors reach the browser only as typed codes with fixed messages. |
| Server egress (a signed request carries an API key) | A misconfigured or hijacked upstream, or a bug, sending an exchange call to another host | Helmet's Content-Security-Policy protects browsers; the outbound guard protects the server (`backend/src/services/exchangeEgress.ts`, tested). Every exchange client and key check may call only `api.binance.com`, `data-api.binance.vision`, `api.bybit.com`, `api.bytick.com` and `www.okx.com`, over https, on the default port, with no credentials in the URL; a redirect is never followed (a 3xx answer is an error). A refusal happens before any request. All Binance calls also share one request-weight governor (`binanceGovernor.ts`): it stays at half the per-minute limit, honours `Retry-After` on 429 and sends nothing for the stated time after a 418 ban. |
| Service availability and cost | Abuse of the LLM allowance | Council run budget (per account and per day), plus rate limits on every route group. |
| Input | Injection, runaway queries | zod validation on audit, trade, export, note and connect inputs; bounded page sizes and look-back windows; no user text is ever turned into a regular expression or a database operator. |
| Provenance | Synthetic data passed off as real | `dataSource` is immutable at the schema level; audit history rows cannot be edited. |

### Known limits

These are real gaps, listed so nobody has to guess.

- The egress guard covers the exchange clients and key checks, not every outbound call of the backend (for example the email provider and OAuth providers are called directly), and the weight governor is per process: a second instance would have its own budget on the same IP.

- Rate limits, the failed-login limit per account, the API-key limit, the CSV-check budget and the Council run budget are held in memory, so they are per instance and reset on a deploy. The per-IP limits rest on `X-Forwarded-For` behind two proxies; a client that reaches the API host directly can vary the address, which is why login has a limit per account as well (10 failures in 15 minutes; it also lets someone lock a login for 15 minutes on purpose).
- **`ENCRYPTION_KEY` rotation (2026-12-15).** Set the new key as `ENCRYPTION_KEY` and keep the old one as `ENCRYPTION_KEY_PREVIOUS` (both 64 hex characters, different; boot refuses anything else and never prints either). A stored credential that fails under the new key is read with the old one and stored again under the new key by the same code that upgrades legacy blobs (`services/keyEnvelope.ts`, test `utils/__tests__/keyRotation.test.ts`), so each exchange connection moves the next time a sync reads it (the scheduler re-syncs accounts stale for more than 24 h). **Limits, stated plainly:** (1) there is no all-at-once command for exchange keys that would not write to the database, so the rotation is finished only when every connection has been read once; (2) a webhook signing secret is read through the previous key but is not re-encrypted until the endpoint is deleted and created again, so keep `ENCRYPTION_KEY_PREVIOUS` set until each endpoint has been re-created; (3) the previous key must not be removed before that. Without `ENCRYPTION_KEY_PREVIOUS`, rotating the key makes every stored blob unreadable and users must connect again. Stored credentials are version 2 envelopes (2026-11-19): AES-GCM associated data of (account id, exchange, field), so a blob copied to another account, exchange or field cannot be decrypted. Blobs made before that have no `v` field; they still decrypt and are stored again as version 2 the next time a sync reads them (`services/keyEnvelope.ts`), or all at once with `backend/src/scripts/migrateKeyEnvelope.ts --apply` (dry run by default). **Until every connection is version 2, someone with write access to the database could still move a legacy blob to another account**; the dry run counts how many remain, and a later change can refuse legacy blobs once the count is 0.
- Registration says when an email already exists, and the login path for an unknown email takes a different time from a known one.
- `POST /api/onboarding/sync` has no cooldown beyond the per-account lock.
- Access to the API host by its own address, without the Vercel front, is possible; the Node runtime moved from 20 (end of life 2026-04-30) to 26, the Active LTS, on 2026-11-19 (nodejs/Release `schedule.json`; `docs/runbooks/DEPLOY.md` §4).
- Billing code exists behind `BILLING_ENABLED` (off); account deletion does not cancel a Stripe subscription, which must be added before billing is turned on.
- There is no separate "reader" model that sanitises free text before it reaches a language model.
  Today the Council receives numeric packets only, and trade notes are never sent to it.
- Error tracking exists (Sentry on all three tiers, scrubbed; see `docs/OBSERVABILITY.md`), but there is no audit log of administrative actions.
- Bybit and OKX key checks follow each exchange's documented permission fields but have not yet been
  exercised against live keys in this repository.
- Dependabot alert 272 (high, 2026-11-17): `picomatch` up to 4.0.7, regular-expression denial of service through repeated extglobs (GHSA-fc5q-39xc-vjpf). Checked on 2026-11-18: GitHub withdrew the advisory on 2026-11-18 and closed the alert as fixed; it lists no patched version, so none exists to install. The package is in `frontend/package-lock.json` only through build and test tools (`@sentry/nextjs` build plugins, `vite`, `vitest`, `eslint`), and a search of the last local build's `.next/server` found no reference to it, so it is build-time only (not confirmed against the Vercel build itself). No override applied. If GitHub re-opens the advisory, check again.
- **Dependency audit gate (2026-11-19).** CI runs `scripts/audit_gate.py` inside the backend, frontend, mcp and ml-service jobs: `npm audit --omit=dev` for the three Node tiers and `pip-audit` on `ml-service/requirements.lock`. It fails on a high or critical npm advisory and on any pip advisory. **Allowance:** an advisory that has no fix and that is build-time only may be listed in `security/audit-allowlist.json` (id, ecosystem, package, reason, `expires` at most about 90 days ahead). The entry applies only while (1) the tool reports no fix, (2) the date has not passed, and (3) this file contains the advisory id, written as a bullet here that says "build-time only" and why. When a fix appears or the date passes, CI fails again: upgrade, or review and renew the entry with a new date. The list is empty today: all four audits are clean (backend, frontend, mcp-server: 0 vulnerabilities; lock file: 84 packages, 0 vulnerabilities).
- **orjson advisories PYSEC-2026-4403, -4404, -4405, -4406 (found 2026-12-15, closed 2026-12-15 by an upgrade, no allowlist entry).** `orjson` 3.13.0, the newest orjson release, has four advisories with no fix (GHSA-8w9h-qcf8-jg86, GHSA-gxwc-9pfr-x84p, GHSA-xx49-6mph-j9xm, GHSA-x24x-6cph-g679). It was a transitive dependency only (`langsmith` and `langgraph-sdk`, under `langgraph`). **Exposure, checked in the code:** no FillScore file imports `orjson`, `langsmith` or `langgraph_sdk` (`grep -rn` over `*.py`, 2026-12-15; the one langgraph import is `ml-service/agents/council.py:28`, `StateGraph`); the installed importers of orjson were `langsmith/_internal/_orjson.py` and the `langgraph_sdk` HTTP, SSE and websocket clients, which run only when a LangSmith tracer or a LangGraph server client is used, and the Council uses neither. **Fix:** `langgraph` 1.3.3 (`ml-service/requirements.txt`) brings `langgraph-sdk` 0.4.17 and `langsmith` 0.16.12 (the lock moved `langchain-core` 1.8.5 to 1.9.5 as well), which depend on `meteorjson` 3.13.0, Trail of Bits' fork of orjson (first release 2026-12-09; its changelog lists fixes for colliding-hash keys on load and the tuple recursion limit on dump; `pip-audit` reports no vulnerability for it, which is not proof of a fix). `orjson` is no longer in `requirements.lock`; `python3 scripts/audit_gate.py pip requirements.lock` reports `ok (0 failing, 0 noted)`; ml-service pytest `2003 passed`. **Risk accepted and stated:** `meteorjson` is a new, temporary fork (its README says Trail of Bits commits to a maintenance window ending 2027-05-31); watch the lock for a successor. This entry is not "build-time only" and no allowlist entry was added. **Checked again 2026-12-16, pin kept, review by 2027-05-01.** `meteorjson` 3.13.0, licence `MPL-2.0 AND (Apache-2.0 OR MIT)`, source `https://github.com/trailofbits/meteorjson`, published by the PyPI organisation `trailofbits` (the wheel's attestation names that repository as the builder). The publisher is not the LangChain organisation; LangChain's own switch to it, `langchain-ai/langgraph` pull request 10101 (merged 2026-12-10), names it as Trail of Bits' fork and links to Trail of Bits' announcement. Reason: `langsmith` 0.16.12 and `langgraph-sdk` 0.4.17 declare `meteorjson>=3.13.0` in place of orjson, and orjson has no fixed release. Sources for each fact: `THIRD_PARTY_LICENSES.md`. The review by 2027-05-01 is a month before the maintenance window the fork's README states.
- **glob GHSA-c6wh-w8c3-cv3g (moderate, found 2026-12-17 by a Dependabot alert; build-time only; allowlisted until 2027-03-15).** `glob` up to 14.0.5: an absolute `ignore` pattern is silently bypassed when the `root` or `cwd` path contains braces. The copy in `backend/package-lock.json` is `glob` 7.2.3, a development dependency (`ts-node-dev` 2.0.0, its newest release, uses `rimraf` 2.7.1, which uses `glob` 7); it is not in the production install (`npm ci --omit=dev`) and is used only by `npm run dev` (a developer's machine). No release of `glob` 7 carries the fix (the patched release is 14.0.6, a different API), `npm audit` reports "No fix available", and replacing `rimraf` with 6.1.5 (glob 15) was tried on paper and fails: `ts-node-dev` reads `rimraf`'s default export, which rimraf 6 does not have (checked in its published CommonJS build). Exposure: `rimraf` never passes an `ignore` option, and the path is the developer's own checkout. To close it: replace `ts-node-dev` (for example by running `ts-node` under Node's own `--watch`), which needs a decision on the dev command; review by 2027-03-15.
- **Dependency audit gate, widened 2026-12-17.** The gate now audits development dependencies too, fails on every npm severity (not only high and critical), and `scripts/audit_gate.py` names every manifest GitHub's dependency graph reads (`COVERED`, `ALSO`; a test compares them with `git ls-files`), because six Dependabot alerts (semver, vite, mongodb x3, glob, all in `backend/package-lock.json`) were open while the gate said "0 failing". The paragraph above on the 2026-11-19 gate describes its first form.
- GitHub Actions are pinned by commit SHA with the version in a comment (`.github/workflows/ci.yml`; a test fails on an unpinned one). The ml-service image installs from `requirements.lock`, the versions CI tests and audits.
- Production deploy gate: Render and Vercel can deploy a commit that failed CI (see `docs/runbooks/DEPLOY.md`). The runbook has the dashboard steps; until the Vercel gate is applied, this is an open gap.
- The git history contains credentials that were later moved to the environment. They have been
  rotated and no longer work.

## For people running their own instance

- Keep every secret in the environment. `.env` files are ignored by git; never commit one.
- Generate `ENCRYPTION_KEY` as 32 random bytes in hex, and `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`
  as long random strings. `JWT_ACCESS_SECRET` must match between the backend and the ml-service.
- Run behind HTTPS (the compose files use Caddy), set `NODE_ENV=production`, and set `FRONTEND_URL`,
  `BACKEND_URL` and `ALLOWED_ORIGINS` explicitly. The backend refuses to start in production without
  the first two.
- Create exchange keys with read permission only, and restrict them to your server's IP where the
  exchange allows it.
- Restrict MongoDB Atlas network access to your servers.
