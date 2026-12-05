/**
 * What may leave the Next.js server in a trace span (order of 2026-12-05, phase B). Pure; applied to every span just before export
 * (`RedactingExporter`), so it holds whatever instrumentation made the span (Next's own spans carry `http.url` with a query string).
 * Same rules as backend/src/observability/otelRedact.ts and ml-service/observability/otel.py (the frontend never imports backend code):
 *  - header attributes, `url.query`, and database statements are dropped;
 *  - a URL attribute loses its query string, fragment and user:password;
 *  - every other string goes through the Sentry scrubber (`sentryScrub.ts`): connection strings, Bearer/Basic values, e-mail addresses and a
 *    query string inside text become `[Filtered]`; an attribute named like a key, secret, token, password, uri, cookie or credential keeps its
 *    name and loses its value (a number or boolean is kept: a token COUNT is not a credential).
 */
import { SENSITIVE_KEY, scrubValue } from './sentryScrub'

const HEADER_KEY = /(^|\.)(request|response)\.headers?(\.|$)|^http\.(request|response)\.header\./i
const DROPPED_KEYS = new Set(['url.query', 'http.query', 'db.query.text', 'db.statement', 'exception.message', 'exception.stacktrace'])
// db.query.parameter.<key> and db.operation.parameter.<key>: the convention names each parameter, and its value is data
const DROPPED_PREFIX = /^db\.(query|operation)\.parameter/
const URL_KEYS = new Set(['url.full', 'url.original', 'http.url', 'http.target', 'http.request.target'])

export function redactUrl(value: string): string {
  const cut = value.search(/[?#]/)
  const base = cut === -1 ? value : value.slice(0, cut)
  return base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@\s]*@/i, '$1')
}

export function redactAttributes(attrs: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (HEADER_KEY.test(k) || DROPPED_KEYS.has(k) || DROPPED_PREFIX.test(k)) continue
    if (URL_KEYS.has(k) && typeof v === 'string') { out[k] = redactUrl(v); continue }
    if (typeof v === 'number' || typeof v === 'boolean') { out[k] = v; continue }
    out[k] = SENSITIVE_KEY.test(k) ? '[Filtered]' : scrubValue(v)
  }
  return out
}

interface SpanLike {
  name: string
  attributes: Record<string, unknown>
  events: Array<{ name: string; attributes?: Record<string, unknown> } & Record<string, unknown>>
  status?: { code: number; message?: string }
  links?: Array<{ attributes?: Record<string, unknown> } & Record<string, unknown>>
}

/**
 * A view of a finished span with name, attributes, event attributes, link attributes and status redacted; the original object is not
 * changed. Error text is never exported (`exception.message`, `exception.stacktrace`, the status message): it can hold any value and the
 * scrubber only knows secret shapes. `exception.type` stays.
 */
export function redactSpan<T extends SpanLike>(span: T): T {
  return Object.create(span, {
    name: { value: String(scrubValue(redactUrl(span.name))), enumerable: true },
    attributes: { value: redactAttributes(span.attributes), enumerable: true },
    events: { value: span.events.map((e) => ({ ...e, attributes: redactAttributes(e.attributes) })), enumerable: true },
    ...(span.status ? { status: { value: { ...span.status, message: '' }, enumerable: true } } : {}),
    ...(span.links ? { links: { value: span.links.map((l) => ({ ...l, attributes: redactAttributes(l.attributes) })), enumerable: true } } : {}),
  }) as T
}

type Result = { code: number; error?: Error }
interface InnerExporter<S> { export(spans: S[], cb: (r: Result) => void): void; shutdown(): Promise<void>; forceFlush?(): Promise<void> }

/** Wraps an exporter: every span is redacted before the inner exporter sees it. */
export class RedactingExporter<S extends SpanLike = SpanLike> {
  constructor(private readonly inner: InnerExporter<S>) {}
  export(spans: S[], cb: (r: Result) => void): void { this.inner.export(spans.map(redactSpan), cb) }
  shutdown(): Promise<void> { return this.inner.shutdown() }
  forceFlush(): Promise<void> { return this.inner.forceFlush ? this.inner.forceFlush() : Promise.resolve() }
}
