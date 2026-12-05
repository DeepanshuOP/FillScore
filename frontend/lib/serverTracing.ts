/**
 * OpenTelemetry for the Next.js SERVER (order of 2026-12-05, phase B). Called from `instrumentation.ts` for the Node.js runtime only; nothing
 * here reaches the browser bundle. OFF unless `OTEL_EXPORTER_OTLP_ENDPOINT` (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) is set and non-empty.
 *
 * With it on, the SDK registers the global tracer provider and context manager, so Next.js's own spans (the request, the render, and each
 * server-side `fetch`) are exported, and the undici instrumentation adds the W3C `traceparent` to those fetches (Node's fetch is undici),
 * which is how a page's call to the backend continues the same trace. Spans leave through `RedactingExporter` (lib/otelRedact.ts).
 * Next.js docs, read 2026-12-05: nextjs.org/docs/app/guides/open-telemetry (manual setup with NodeSDK in the nodejs runtime).
 * The Sentry browser SDK does not run on the server here (`instrumentation-client.ts` only), so there is no second provider to reconcile.
 */
import { RedactingExporter } from './otelRedact'

export interface TracingHandle { shutdown(): Promise<void> }

export function tracingEndpoint(env: Record<string, string | undefined> = process.env): string | null {
  const v = (env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim()
  return v || null
}

let handle: TracingHandle | null = null

/** Start tracing when configured; null when off. `exporter` is for tests (it replaces the OTLP one and is still wrapped by the redaction). */
export function startServerTracing(env: Record<string, string | undefined> = process.env, exporter?: unknown): TracingHandle | null {
  if (handle) return handle
  if (!exporter && !tracingEndpoint(env)) return null
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { NodeSDK } = require('@opentelemetry/sdk-node') as typeof import('@opentelemetry/sdk-node')
  const { BatchSpanProcessor } = require('@opentelemetry/sdk-trace') as typeof import('@opentelemetry/sdk-trace')
  const { resourceFromAttributes, envDetector } = require('@opentelemetry/resources') as typeof import('@opentelemetry/resources')
  const { ATTR_SERVICE_NAME } = require('@opentelemetry/semantic-conventions') as typeof import('@opentelemetry/semantic-conventions')
  const { UndiciInstrumentation } = require('@opentelemetry/instrumentation-undici') as typeof import('@opentelemetry/instrumentation-undici')
  const inner = exporter ?? new (require('@opentelemetry/exporter-trace-otlp-http') as typeof import('@opentelemetry/exporter-trace-otlp-http')).OTLPTraceExporter()
  /* eslint-enable @typescript-eslint/no-require-imports */
  // Traces only. NodeSDK's default for metrics and logs is an OTLP exporter to the same endpoint (an export every 60 s, and a flush on
  // shutdown that retried for 8 s when nothing answered: measured); this order asks for traces, so the other two are switched off unless set.
  process.env.OTEL_METRICS_EXPORTER ||= 'none'
  process.env.OTEL_LOGS_EXPORTER ||= 'none'
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: (env.OTEL_SERVICE_NAME || 'fillscore-frontend').trim() }),
    resourceDetectors: [envDetector],   // OTEL_RESOURCE_ATTRIBUTES only: the default process detector records the command line, which can carry a secret
    spanProcessors: [new BatchSpanProcessor({ exporter: new RedactingExporter(inner as never) as never })],
    instrumentations: [new UndiciInstrumentation()],
  })
  sdk.start()
  handle = { shutdown: async () => { await sdk.shutdown(); handle = null } }
  return handle
}
