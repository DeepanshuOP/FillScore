/**
 * What may leave the process in a trace span (order of 2026-12-05, phase B). Pure, and applied to every span just before export
 * (`RedactingExporter`), so it holds whichever instrumentation made the span:
 *  - header attributes are dropped (the HTTP instrumentation records none by default; this is the second lock);
 *  - a URL loses its query string, its fragment and any user:password part (`?dl=<token>` and OAuth `?code=` live there);
 *  - a database statement (it can hold values) is dropped;
 *  - any other string passes through the Sentry scrubber (`scrub.ts`): connection strings, Bearer/Basic values, e-mail addresses and
 *    a query string inside free text become `[Filtered]`, and an attribute named like a key, secret, token, password, uri, cookie or
 *    credential keeps its name and loses its value.
 * Same rules as the Sentry scrubber, so an event and a span never disagree about what is secret.
 */
import { FILTERED, scrubValue } from './scrub';

const HEADER_KEY = /(^|\.)(request|response)\.headers?(\.|$)|^http\.(request|response)\.header\./i;
const DROPPED_KEYS = new Set(['url.query', 'http.query', 'db.query.text', 'db.statement', 'exception.message', 'exception.stacktrace']);
// db.query.parameter.<key> and db.operation.parameter.<key>: the convention names each parameter, and its value is data
const DROPPED_PREFIX = /^db\.(query|operation)\.parameter/;
const URL_KEYS = new Set(['url.full', 'url.original', 'http.url', 'http.target', 'http.request.target']);

/** A URL without its query string, fragment and credentials. A value that is not a URL (a path, a template) loses only `?...` and `#...`. */
export function redactUrl(value: string): string {
    const cut = value.search(/[?#]/);
    const base = cut === -1 ? value : value.slice(0, cut);
    return base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@\s]*@/i, '$1');
}

export function redactAttributes(attrs: Record<string, unknown> | undefined): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(attrs ?? {})) {
        if (HEADER_KEY.test(k) || DROPPED_KEYS.has(k) || DROPPED_PREFIX.test(k)) continue;
        if (URL_KEYS.has(k) && typeof v === 'string') { out[k] = redactUrl(v); continue; }
        // a number or boolean is kept even under a name that holds "token" (a token COUNT is not a credential); everything else is scrubbed
        out[k] = typeof v === 'number' || typeof v === 'boolean' ? v : (scrubValue({ [k]: v }) as Record<string, unknown>)[k];
    }
    return out;
}

interface SpanLike {
    name: string;
    attributes: Record<string, unknown>;
    events: Array<{ name: string; attributes?: Record<string, unknown> } & Record<string, unknown>>;
    status?: { code: number; message?: string };
    links?: Array<{ attributes?: Record<string, unknown> } & Record<string, unknown>>;
}

/**
 * A view of a finished span with its name, attributes, event attributes, link attributes and status redacted. The original object is not
 * changed. Error text is never exported (`exception.message`, `exception.stacktrace`, the status message): it can hold any value, and the
 * scrubber only knows secret shapes. `exception.type` stays, so a trace still says what kind of error it was.
 */
export function redactSpan<T extends SpanLike>(span: T): T {
    return Object.create(span, {
        name: { value: String(scrubValue(redactUrl(span.name))), enumerable: true },
        attributes: { value: redactAttributes(span.attributes), enumerable: true },
        events: { value: span.events.map(e => ({ ...e, attributes: redactAttributes(e.attributes) })), enumerable: true },
        ...(span.status ? { status: { value: { ...span.status, message: '' }, enumerable: true } } : {}),
        ...(span.links ? { links: { value: span.links.map(l => ({ ...l, attributes: redactAttributes(l.attributes) })), enumerable: true } } : {}),
    }) as T;
}

/** Wraps an exporter: every span is redacted before the inner exporter sees it. */
export class RedactingExporter<S extends SpanLike = SpanLike> {
    constructor(private readonly inner: { export(spans: S[], cb: (r: { code: number; error?: Error }) => void): void; shutdown(): Promise<void>; forceFlush?(): Promise<void> }) {}
    export(spans: S[], cb: (r: { code: number; error?: Error }) => void): void { this.inner.export(spans.map(redactSpan), cb); }
    shutdown(): Promise<void> { return this.inner.shutdown(); }
    forceFlush(): Promise<void> { return this.inner.forceFlush ? this.inner.forceFlush() : Promise.resolve(); }
}

export { FILTERED };
