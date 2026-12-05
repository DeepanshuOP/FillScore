// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { trace } from '@opentelemetry/api'
import { startServerTracing, tracingEndpoint } from './serverTracing'

// Order of 2026-12-05, phase B: tracing for the Next.js server. Off unless an OTLP endpoint is configured. When on, a server-side fetch (the
// share page and the OG image call the backend this way) carries the W3C traceparent of the active span, and no span carries a query string
// or a header. Secrets are made at run time.
const secret = () => randomBytes(12).toString('hex')

describe('server tracing is off by default', () => {
  it.each([[{}], [{ OTEL_EXPORTER_OTLP_ENDPOINT: '' }], [{ OTEL_EXPORTER_OTLP_ENDPOINT: '  ' }]])('no endpoint (%j): nothing starts', (env) => {
    expect(tracingEndpoint(env)).toBeNull()
    expect(startServerTracing(env)).toBeNull()
    const span = trace.getTracer('probe').startSpan('x')
    expect(span.isRecording()).toBe(false)
    expect(span.spanContext().traceId).toBe('00000000000000000000000000000000')
  })
  it('either endpoint variable turns it on', () => {
    expect(tracingEndpoint({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' })).toBe('http://localhost:4318')
    expect(tracingEndpoint({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://localhost:4318/v1/traces' })).toBe('http://localhost:4318/v1/traces')
  })
})

describe('server tracing on, with an in-memory exporter', () => {
  let handle: { shutdown(): Promise<void> } | null = null
  afterEach(async () => { await handle?.shutdown(); handle = null })

  it('forwards the active span\'s traceparent on a server-side fetch and exports no query string or header', async () => {
    const exported: Array<{ name: string; attributes: Record<string, unknown>; events: unknown[]; spanContext(): { traceId: string } }> = []
    handle = startServerTracing({ OTEL_SERVICE_NAME: 'fillscore-frontend-test' }, {
      export: (spans: never[], cb: (r: { code: number }) => void) => { exported.push(...(spans as never[])); cb({ code: 0 }) },
      shutdown: async () => {},
    } as never)
    expect(handle).not.toBeNull()
    const t = secret()
    const seen: http.IncomingHttpHeaders[] = []
    const server = http.createServer((req, res) => { seen.push(req.headers); res.end('ok') })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const port = (server.address() as AddressInfo).port

    let traceId = ''
    await trace.getTracer('page').startActiveSpan('render /share', async (span) => {
      traceId = span.spanContext().traceId
      await fetch(`http://127.0.0.1:${port}/api/audit/share/x?dl=${t}`, { headers: { Authorization: `Bearer ${t}` } })
      span.end()
    })
    await new Promise<void>((r) => server.close(() => r()))
    await handle!.shutdown(); handle = null

    expect(String(seen[0].traceparent)).toMatch(new RegExp(`^00-${traceId}-[0-9a-f]{16}-0[01]$`))
    expect(exported.filter((s) => s.spanContext().traceId === traceId).length).toBeGreaterThanOrEqual(2)   // the page span and the fetch span
    const dump = JSON.stringify(exported.map((s) => ({ n: s.name, a: s.attributes, e: s.events })))
    expect(dump).not.toContain(t)
    expect(dump).not.toMatch(/authorization|cookie/i)
    expect(dump).not.toContain('dl=')
  })
})
