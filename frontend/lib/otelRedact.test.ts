import { describe, it, expect } from 'vitest'
import { randomBytes } from 'node:crypto'
import { redactUrl, redactAttributes, redactSpan, RedactingExporter } from './otelRedact'

// Order of 2026-12-05, phase B: what may leave the Next.js server in a trace span. Same rules as backend/src/observability/otelRedact.ts and
// ml-service/observability/otel.py (the frontend never imports backend code: the three are tested alike). Secrets are made at run time.
const secret = () => randomBytes(12).toString('hex')

describe('redactUrl', () => {
  it('drops the query string, the fragment and user:password', () => {
    const t = secret()
    expect(redactUrl(`https://u:${t}@api.example.com/v1/x?dl=${t}&token=${t}#frag`)).toBe('https://api.example.com/v1/x')
  })
  it('leaves a plain path and a route template alone, and cuts a path that carries only a query', () => {
    expect(redactUrl('/api/audit/orders-summary')).toBe('/api/audit/orders-summary')
    expect(redactUrl('GET /share/[userId]')).toBe('GET /share/[userId]')
    expect(redactUrl('/api/x?a=1')).toBe('/api/x')
  })
})

describe('redactAttributes', () => {
  it('drops header attributes, url.query and a database statement', () => {
    const t = secret()
    expect(redactAttributes({
      'http.request.header.authorization': `Bearer ${t}`, 'http.response.header.set-cookie': t, 'url.query': `token=${t}`,
      'db.statement': t, 'db.query.text': t, 'http.method': 'GET',
    })).toEqual({ 'http.method': 'GET' })
  })
  it('strips the query from every URL attribute name in use, including the `http.url` of Next.js\'s own fetch span', () => {
    const t = secret()
    expect(redactAttributes({
      'url.full': `https://h.example/a?token=${t}`, 'http.url': `https://h.example/b?dl=${t}`, 'http.target': `/c?code=${t}`, 'url.path': '/d',
    })).toEqual({ 'url.full': 'https://h.example/a', 'http.url': 'https://h.example/b', 'http.target': '/c', 'url.path': '/d' })
  })
  it('filters a secret-named attribute and secret shapes inside text, keeps numbers', () => {
    const t = secret()
    const out = redactAttributes({
      'app.api_key': t, 'app.note': `mongodb+srv://user:${t}@cluster.example/db failed for owner@example.com`, 'app.auth': `Bearer ${t}`,
      'app.count': 3, 'app.list': ['ok', `Basic ${t}`], 'gen_ai.usage.input_tokens': 11,
    })
    expect(out['app.api_key']).toBe('[Filtered]')
    expect(out['app.note']).toBe('[Filtered] failed for [Filtered]')
    expect(out['app.auth']).toBe('[Filtered]')
    expect(out['app.count']).toBe(3)
    expect(out['gen_ai.usage.input_tokens']).toBe(11)
    expect(out['app.list']).toEqual(['ok', '[Filtered]'])
    expect(JSON.stringify(out)).not.toContain(t)
  })
})

describe('redactSpan and RedactingExporter', () => {
  const makeSpan = (t: string) => ({
    name: `GET https://h.example/x?token=${t}`,
    attributes: { 'url.full': `https://h.example/x?token=${t}`, 'http.request.header.authorization': `Bearer ${t}`, 'http.method': 'GET' },
    events: [{ name: 'exception', attributes: { 'exception.message': `failed Bearer ${t}` } }],
  })
  it('leaves no secret in name, attributes or events, and leaves the original untouched', () => {
    const t = secret()
    const span = makeSpan(t)
    const red = redactSpan(span)
    expect(JSON.stringify({ n: red.name, a: red.attributes, e: red.events })).not.toContain(t)
    expect(red.name).toBe('GET https://h.example/x')
    expect(red.attributes).toEqual({ 'url.full': 'https://h.example/x', 'http.method': 'GET' })
    expect(red.events[0].attributes).toEqual({}) // phase B review: was { 'exception.message': 'failed [Filtered]' }; the message is now dropped outright (next test)
    expect(JSON.stringify(span)).toContain(t)
  })
  // Phase B review (2026-12-05): the scrubber only knows secret SHAPES; error text can carry any value, so exception text, the status
  // message and db parameter values are never exported.
  it('exports an exception event with its type only, an empty status message, redacted links, and no db parameter', () => {
    const t = secret()
    const span = {
      name: 'GET /x', attributes: {},
      events: [{ name: 'exception', attributes: { 'exception.type': 'TypeError', 'exception.message': `my pw is ${t}`, 'exception.stacktrace': `Error: my pw is ${t}\n  at f`, 'exception.escaped': true } }],
      status: { code: 2, message: `my pw is ${t}` },
      links: [{ context: {}, attributes: { 'app.api_key': t, 'url.full': `https://h.example/l?token=${t}` } }],
    }
    const red = redactSpan(span)
    expect(red.events[0].attributes).toEqual({ 'exception.type': 'TypeError', 'exception.escaped': true })
    expect(red.status).toEqual({ code: 2, message: '' })
    expect(red.links![0].attributes).toEqual({ 'app.api_key': '[Filtered]', 'url.full': 'https://h.example/l' })
    expect(JSON.stringify({ e: red.events, s: red.status, l: red.links })).not.toContain(t)
    expect(redactAttributes({ 'db.query.parameter.user': t, 'db.operation.parameter.x': t, 'db.system': 'mongodb' })).toEqual({ 'db.system': 'mongodb' })
  })
  it('the exporter hands only redacted spans to the inner exporter', async () => {
    const t = secret()
    const seen: unknown[] = []
    const inner = { export: (spans: unknown[], cb: (r: { code: number }) => void) => { seen.push(...spans); cb({ code: 0 }) }, shutdown: async () => {} }
    const exp = new RedactingExporter(inner as never)
    await new Promise<void>((resolve) => exp.export([makeSpan(t)] as never, () => resolve()))
    const s = seen[0] as ReturnType<typeof makeSpan>
    expect(JSON.stringify({ n: s.name, a: s.attributes, e: s.events })).not.toContain(t)
  })
})
