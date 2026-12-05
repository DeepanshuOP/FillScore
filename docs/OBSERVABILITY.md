# Observability

Everything here is a **no-op unless its env var is set**. Nothing breaks without them, CI needs no secrets.

## What is sent where

| Signal | Where | Enabled by | Sent |
|---|---|---|---|
| Errors, backend (Node) | Sentry | `SENTRY_DSN` | exception, stack, route, `request_id` and `account_hash` tags |
| Errors, frontend (Next, browser) | Sentry | `NEXT_PUBLIC_SENTRY_DSN` | exception, stack, route |
| Errors, ml-service (FastAPI) | Sentry | `SENTRY_DSN` | exception, stack, route, `request_id` and `account_hash` tags |
| LLM calls (one OTel trace per Council run, one span per router HTTP attempt) | Langfuse via OTLP/HTTP | `LANGFUSE_PUBLIC_KEY` + `LANGFUSE_SECRET_KEY` + `LANGFUSE_HOST` (all three) | model, provider, role, latency, tokens in/out, attempt, paced wait, outcome |
| Structured request logs | stdout (Render/Vercel logs) | always | `requestId`, method, path, status, ms, 12-hex `account` hash |

Optional: `SENTRY_ENVIRONMENT` (defaults to `production` on Render, else `dev`).

## What is never sent

- Request bodies, query strings, cookies, `Authorization`, and any field whose name matches
  `key|secret|token|password|passphrase|passwd|uri|authorization|cookie|credential`
  (this covers exchange API key payloads). Connection strings and `Bearer`/`Basic` values inside
  strings are replaced with `[Filtered]`. `sendDefaultPii` is off, `user` is dropped from every event.
  Scrubbers: `backend/src/observability/scrub.ts`, `frontend/lib/sentryScrub.ts`,
  `ml-service/observability/scrub.py` (each unit-tested).
- Emails and raw account ids: logs and tags carry only `sha256(accountId)[:12]`.
- Prompt and response **text is attached to a span only for demo accounts** (`demo-*`, from
  `VALID_DEMO_USERS`). For real users spans carry metadata only, never trade data, keys or text.
- No LLM-emitted number is ever recorded as a result; token counts and latencies come from the provider
  response and the local clock.

## Linking an error to its logs

Every response carries `x-request-id`. The same id is in the JSON log line, in the 500 response body
(`requestId`, backend) and as the Sentry tag `request_id`. Search the logs for it.
Each Council run stores `trace_id` on its `council_runs` doc: paste it into Langfuse to see the run's calls.

## Distributed tracing (order of 2026-12-05)

OpenTelemetry in all three tiers, **off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set** (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`; the HTTP
exporter appends `/v1/traces` to the first). With neither, no provider starts and no module is patched (a test per tier checks it).
Only traces are exported: the SDK's default metrics and logs exporters are switched off (`OTEL_METRICS_EXPORTER` and `OTEL_LOGS_EXPORTER`
default to `none`; set them yourself to change that). `OTEL_SERVICE_NAME` names a tier (defaults `fillscore-frontend`, `fillscore-backend`,
`fillscore-ml`).

| Tier | Started by | Spans |
|---|---|---|
| Next.js server | `frontend/instrumentation.ts` (Node.js runtime only) -> `frontend/lib/serverTracing.ts` | Next's own request, render and `fetch` spans; undici adds `traceparent` to each server-side fetch |
| Express backend | `backend/src/observability/tracingEntry.ts`, imported first in `index.ts` | inbound HTTP, Express routes, MongoDB driver (mongoose uses it; statements are never recorded), outbound axios and fetch |
| FastAPI ml-service | `ml-service/observability/otel.py`, called from `main.py` | inbound requests, httpx (the Groq, OpenAI and Anthropic SDKs use it, so every Council model call is a client span), pymongo, and one `llm.<role>` span per Council attempt (metadata only) |

**One trace.** W3C `traceparent` is continued on every inbound request and written on every outbound call, so a page render, the
backend call it makes, the backend's call to the ml-service and the model calls under it are one trace. The browser's own calls to
`/api` go through the Next.js rewrite proxy, which forwards what the browser sent (nothing): those requests start at the backend.

**One request id.** The backend honours a safe incoming `x-request-id` (or makes one), forwards it to the ml-service
(`callMlInternal`, `requestMeasurement`), and the ml-service honours it. Inside a request every backend `console.*` line and every ml-service `print` line carries
it (`requestId`, and `traceId` while tracing is on; the ml-service also sets `request_id` on each `logging` record, but no log formatter prints it, so
uvicorn's and libraries' own log lines do not show it), the response has the `x-request-id` header, and every error body has `requestId`
(backend: already; ml-service: new). The Next.js server does not send an id of its own: a unique header on a server-side `fetch` would change
Next's data-cache key and defeat `revalidate`; use the trace id to follow a page render.

**What a span never holds.** Every tier exports through a redacting exporter (`backend/src/observability/otelRedact.ts`,
`frontend/lib/otelRedact.ts`, `ml-service/observability/otel.py`; each unit-tested with secrets made at run time): header attributes, `url.query`,
database statements and `db.query.parameter.*` / `db.operation.parameter.*` values are dropped; **error text is never exported** (an exception event keeps
`exception.type` only: `exception.message`, `exception.stacktrace` and the span's status message are removed, because a driver or parser error can quote
any value and the scrubber only knows secret shapes); link attributes are redacted like span attributes; URL attributes lose their query string, fragment and credentials; any other string passes through the
same scrubber as Sentry; an attribute named like a key, secret, token, password, uri, cookie or credential keeps its name and loses its value
(a number is kept: a token *count* is not a credential). Prompt and response text is not put on these spans at all (the Langfuse spans above
are unchanged and still carry it for demo accounts only). Resource attributes come from `OTEL_RESOURCE_ATTRIBUTES` only (the default process
detector records the command line).

**Sentry.** With tracing off nothing about Sentry changes. With it on in the backend, Sentry is initialised after our provider with
`enableOpenTelemetrySetup: false` and `openTelemetryIntegration()` and no sample rate, as Sentry's v11 custom-setup page documents
(docs.sentry.io/platforms/javascript/guides/node/opentelemetry/custom-setup/, read 2026-12-05): errors are still captured and linked to the
active span, and Sentry starts no second provider. The ml-service's Sentry runs with `traces_sample_rate=0` and starts none. The frontend
uses Sentry in the browser only.

**Run it locally.** `docker compose --profile tracing up jaeger` starts Jaeger 2.23.0 (UI on 16686, OTLP/HTTP on 4318, in-memory storage;
`docker-compose.yml`, pinned image, opt-in profile: a plain `docker compose up` is unchanged). Then start each tier with
`OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` and open http://localhost:16686.

**Not done (BLOCKED, 2026-12-05).** The two committed trace screenshots the order asked for (one Council run, one audit request) were not
made. Docker is not available in this WSL distribution (`docker: command not found`), so the fallback was the pinned Jaeger release binary;
downloading it worked (the release's checksum file lists the binaries, not the tarball), but the step that unpacked and started it was
denied by the session's permission classifier and was not worked around. The downloaded files were deleted. A screenshot needs a running
Jaeger (or another OTLP trace viewer) that Deepanshu approves here, and a live Council run needs a Groq key the service can read. What is
verified instead: each tier's tests above show the exported spans (trace continuation, `traceparent` forwarding, redaction) against an in-memory
exporter; the compose file is checked by `ml-service/tests/test_compose_tracing.py`. Not verified: the OTLP/HTTP export to a real collector,
and the look of a waterfall.

## Env var names

`SENTRY_DSN` (backend + ml-service), `NEXT_PUBLIC_SENTRY_DSN` (frontend, inlined at build time),
`SENTRY_ENVIRONMENT`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST`,
`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES`.
