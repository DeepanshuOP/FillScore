import * as Sentry from '@sentry/node';
import { beforeSend } from './scrub';

// No-op unless SENTRY_DSN is set. Returns whether Sentry was initialised.
// `otelOn`: our own OpenTelemetry provider is running (observability/tracing.ts). Then, as Sentry v11's custom-setup page documents
// (docs.sentry.io/platforms/javascript/guides/node/opentelemetry/custom-setup/, read 2026-12-05), Sentry does not set up a provider
// (`enableOpenTelemetrySetup: false`), links errors to the active span (`openTelemetryIntegration`) and leaves the sample rate unset
// (sampling belongs to the OTel provider). Otherwise the options are exactly what they were before the order of 2026-12-05.
export function initSentry(env: NodeJS.ProcessEnv = process.env, otelOn = false): boolean {
    const dsn = (env.SENTRY_DSN ?? '').trim();
    if (!dsn) return false;
    // Mode "none": the rejection is still captured, but the SDK does not print its stack (which holds the message) to our logs.
    // processHandlers.ts logs it by name.
    const unhandledRejections = Sentry.onUnhandledRejectionIntegration({ mode: 'none' });
    Sentry.init({
        dsn,
        ...({ sendDefaultPii: false } as object), // v11 types dropped it for dataCollection; keep both, PII off
        dataCollection: { userInfo: false },
        ...(otelOn
            ? { enableOpenTelemetrySetup: false, integrations: [Sentry.openTelemetryIntegration(), unhandledRejections] }
            : { tracesSampleRate: 0, integrations: [unhandledRejections] }),
        environment: env.SENTRY_ENVIRONMENT || (env.RENDER ? 'production' : 'dev'),
        beforeSend: beforeSend as never,
    });
    return true;
}

// Ties a Sentry event to the structured log line (same request id).
export function captureWithRequestId(err: unknown, requestId: string, accountHash?: string): void {
    Sentry.withScope((scope) => {
        scope.setTag('request_id', requestId);
        if (accountHash) scope.setTag('account_hash', accountHash);
        Sentry.captureException(err);
    });
}
