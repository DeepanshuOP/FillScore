/**
 * One request id in every log line written while a request is handled (order of 2026-12-05, phase B).
 * `requestLog` opens an AsyncLocalStorage context per request; `installRequestIdLogging` wraps the console methods so a line written inside
 * the context carries the id (and the trace id when tracing is on). A line that is a JSON object gets `requestId` added to it; any other
 * line gets a `[requestId=<id>]` prefix. A line that already holds the id is left alone. Outside a request nothing changes.
 */
import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext { requestId: string }
export const requestStore = new AsyncLocalStorage<RequestContext>();
export const currentRequestId = (): string | undefined => requestStore.getStore()?.requestId;

/** Headers that carry the request's id to another service (`{}` outside a request). The W3C `traceparent` is added by the HTTP/undici
 *  instrumentation when tracing is on, not here. */
export function outboundRequestHeaders(): Record<string, string> {
    const id = currentRequestId();
    return id ? { 'x-request-id': id } : {};
}

/** The active trace id, when OpenTelemetry is on and a span is active (a no-op otherwise: the API's no-op tracer returns no valid span). */
export function currentTraceId(): string | undefined {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { trace } = require('@opentelemetry/api') as typeof import('@opentelemetry/api');
        const ctx = trace.getActiveSpan()?.spanContext();
        return ctx && ctx.traceId && /[1-9a-f]/.test(ctx.traceId) ? ctx.traceId : undefined;
    } catch { return undefined; }
}

const METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const;
let installed = false;

export function tagLine(args: unknown[], requestId: string, traceId?: string): unknown[] {
    const first = args[0];
    const tag = `requestId=${requestId}${traceId ? ` traceId=${traceId}` : ''}`;
    if (typeof first === 'string') {
        if (first.includes(requestId)) return args;
        if (first.startsWith('{')) {
            try {
                const o = JSON.parse(first);
                if (o && typeof o === 'object' && !Array.isArray(o)) {
                    return [JSON.stringify({ ...o, requestId, ...(traceId && !('traceId' in o) ? { traceId } : {}) }), ...args.slice(1)];
                }
            } catch { /* not JSON: fall through to the prefix */ }
        }
        return [`[${tag}] ${first}`, ...args.slice(1)];
    }
    return [`[${tag}]`, ...args];
}

/** Wrap the console once. `traceId` is injectable for tests. */
export function installRequestIdLogging(target: Console = console, traceId: () => string | undefined = currentTraceId): void {
    if (target === console && installed) return;
    if (target === console) installed = true;
    for (const m of METHODS) {
        const orig = target[m].bind(target) as (...a: unknown[]) => void;
        target[m] = ((...args: unknown[]) => {
            const id = currentRequestId();
            return id ? orig(...tagLine(args, id, traceId())) : orig(...args);
        }) as never;
    }
}
