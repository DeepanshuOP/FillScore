/**
 * OpenTelemetry tracing for the backend (order of 2026-12-05, phase B). OFF unless an OTLP endpoint is configured:
 * `OTEL_EXPORTER_OTLP_ENDPOINT` (or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`) set and non-empty. With neither, `startTracing` does nothing: no
 * provider, no instrumentation, no patched module (tested). With one, the SDK owns the tracer provider, instruments http (inbound Express
 * requests and outbound axios), Express routes, the MongoDB driver (mongoose uses it) and undici (Node's global fetch, so the call to the
 * ml-service and to other services carries a W3C `traceparent`), and exports through `RedactingExporter` (see otelRedact.ts: no header,
 * query string, credential or database statement leaves the process).
 *
 * Sentry (v11, docs.sentry.io/platforms/javascript/guides/node/opentelemetry/custom-setup/, read 2026-12-05): when this provider is on, Sentry is
 * initialised after it with `enableOpenTelemetrySetup: false` and `openTelemetryIntegration()` (see sentry.ts), so errors are still captured and
 * linked to the active span and Sentry does not start a second provider. With tracing off nothing about Sentry changes.
 *
 * This module must run before express/http/mongodb are first required: index.ts imports it first.
 */
import { RedactingExporter } from './otelRedact';

export interface TracingHandle { shutdown(): Promise<void> }

export function tracingEndpoint(env: NodeJS.ProcessEnv = process.env): string | null {
    const v = (env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim();
    return v || null;
}

let handle: TracingHandle | null = null;

/** Start tracing when configured. Returns the handle, or null when tracing is off (or already running: the same handle). `exporter` is for tests. */
export function startTracing(env: NodeJS.ProcessEnv = process.env, exporter?: { export: (s: never[], cb: (r: { code: number }) => void) => void; shutdown(): Promise<void> }): TracingHandle | null {
    if (handle) return handle;
    if (!exporter && !tracingEndpoint(env)) return null;
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { NodeSDK } = require('@opentelemetry/sdk-node') as typeof import('@opentelemetry/sdk-node');
    const { BatchSpanProcessor } = require('@opentelemetry/sdk-trace') as typeof import('@opentelemetry/sdk-trace');
    const { resourceFromAttributes, envDetector } = require('@opentelemetry/resources') as typeof import('@opentelemetry/resources');
    const { ATTR_SERVICE_NAME } = require('@opentelemetry/semantic-conventions') as typeof import('@opentelemetry/semantic-conventions');
    const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http') as typeof import('@opentelemetry/instrumentation-http');
    const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express') as typeof import('@opentelemetry/instrumentation-express');
    const { MongoDBInstrumentation } = require('@opentelemetry/instrumentation-mongodb') as typeof import('@opentelemetry/instrumentation-mongodb');
    const { UndiciInstrumentation } = require('@opentelemetry/instrumentation-undici') as typeof import('@opentelemetry/instrumentation-undici');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const inner = exporter ?? new (require('@opentelemetry/exporter-trace-otlp-http') as typeof import('@opentelemetry/exporter-trace-otlp-http')).OTLPTraceExporter();
    // Traces only. NodeSDK's default for metrics and logs is an OTLP exporter to the same endpoint (an export every 60 s, and a flush on
    // shutdown that retried for 8 s when nothing answered: measured); this order asks for traces, so the other two are off unless set.
    process.env.OTEL_METRICS_EXPORTER ||= 'none';
    process.env.OTEL_LOGS_EXPORTER ||= 'none';
    const sdk = new NodeSDK({
        resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: (env.OTEL_SERVICE_NAME || 'fillscore-backend').trim() }),
        resourceDetectors: [envDetector],   // OTEL_RESOURCE_ATTRIBUTES only: the default process detector records the command line, which can carry a secret
        spanProcessors: [new BatchSpanProcessor({ exporter: new RedactingExporter(inner as never) as never })],   // sdk-trace 3.x takes an options object
        instrumentations: [
            new HttpInstrumentation({ ignoreIncomingRequestHook: req => (req.url ?? '').startsWith('/health') }),
            new ExpressInstrumentation(),
            new MongoDBInstrumentation({ enhancedDatabaseReporting: false, dbStatementSerializer: () => '' }),   // never a statement: it can hold values
            new UndiciInstrumentation(),
        ],
    });
    sdk.start();
    handle = { shutdown: async () => { await sdk.shutdown(); handle = null; } };
    return handle;
}
