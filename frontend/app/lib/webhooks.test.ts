import { describe, it, expect, vi } from 'vitest'
import { attemptLine, deliverySummary, urlProblem, listWebhooks, createWebhook, deleteWebhook, sendTestEvent, listDeliveries, WEBHOOK_EVENT_LABELS, type Delivery } from './webhooks'

// Order of 2026-12-05, C2: the calls behind Settings > Webhooks and the words for what the server reports. No number here is computed:
// times, statuses and durations are shown as the server stored them.
const auth = { accessToken: 't', refreshAccessToken: async () => null }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('attemptLine', () => {
  it('shows the UTC time, the HTTP status and the duration as stored', () => {
    expect(attemptLine({ at: '2026-12-05T10:01:02.345Z', status: 500, ms: 120, error: null })).toBe('2026-12-05 10:01:02 UTC  HTTP 500  120 ms')
  })
  it('names a transport error by its stored code and shows no status', () => {
    expect(attemptLine({ at: '2026-12-05T10:01:02.000Z', status: null, ms: 5000, error: 'timeout' })).toBe('2026-12-05 10:01:02 UTC  timed out  5000 ms')
    expect(attemptLine({ at: '2026-12-05T10:01:02.000Z', status: null, ms: 3, error: 'blocked_address' })).toBe('2026-12-05 10:01:02 UTC  address not allowed  3 ms')
    expect(attemptLine({ at: '2026-12-05T10:01:02.000Z', status: null, ms: 0, error: 'something_new' })).toBe('2026-12-05 10:01:02 UTC  error: something_new  0 ms')
  })
})

describe('deliverySummary', () => {
  const base: Delivery = { id: 'd1', endpointId: 'e1', event: 'sync.completed', state: 'pending', createdAt: '2026-12-05T10:00:00.000Z', attempts: [] }
  it('says what happened, in the past tense', () => {
    expect(deliverySummary({ ...base, state: 'delivered', attempts: [{ at: 'x', status: 200, ms: 1, error: null }] })).toBe('Delivered after 1 attempt')
    expect(deliverySummary({ ...base, state: 'delivered', attempts: [{ at: 'x', status: 503, ms: 1, error: null }, { at: 'y', status: 200, ms: 1, error: null }] })).toBe('Delivered after 2 attempts')
    expect(deliverySummary({ ...base, state: 'failed', attempts: new Array(5).fill({ at: 'x', status: 500, ms: 1, error: null }) })).toBe('Failed after 5 attempts')
    expect(deliverySummary({ ...base, state: 'pending', attempts: [{ at: 'x', status: 500, ms: 1, error: null }] })).toBe('Waiting to retry after 1 attempt')
    expect(deliverySummary(base)).toBe('Queued')
  })
})

describe('urlProblem', () => {
  it('has a sentence for every reason the server gives, and a fallback', () => {
    for (const r of ['invalid_url', 'url_too_long', 'not_https', 'credentials_in_url', 'address_not_allowed', 'unresolvable_host']) {
      expect(urlProblem(r).length).toBeGreaterThan(20)
      expect(urlProblem(r)).not.toBe(urlProblem('unknown_reason'))
    }
    expect(urlProblem('not_https')).toBe('The address must start with https://.')
  })
})

describe('labels', () => {
  it('names both events and the test event', () => {
    expect(WEBHOOK_EVENT_LABELS['sync.completed']).toBe('A sync finished')
    expect(WEBHOOK_EVENT_LABELS['audit.ready']).toBe('An AI review finished')
    expect(WEBHOOK_EVENT_LABELS['webhook.test']).toBe('Test event')
  })
})

describe('calls', () => {
  it('listWebhooks reads endpoints, the event names and the limit', async () => {
    const f = vi.fn<(...a: unknown[]) => Promise<Response>>(async () => json(200, { endpoints: [{ id: 'e1', url: 'https://h.example/x', events: ['sync.completed'], createdAt: 'c' }], events: ['sync.completed', 'audit.ready'], limit: 5 }))
    const r = await listWebhooks(auth, f as never)
    expect(r).toEqual({ ok: true, endpoints: [{ id: 'e1', url: 'https://h.example/x', events: ['sync.completed'], createdAt: 'c' }], events: ['sync.completed', 'audit.ready'], limit: 5 })
    expect(String(f.mock.calls[0][0])).toMatch(/\/webhooks$/)
  })
  it('createWebhook returns the secret on 201 and the server\'s reason on 400', async () => {
    const ok = await createWebhook({ url: 'https://h.example/x', events: ['audit.ready'] }, auth, (async (_u: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body))).toEqual({ url: 'https://h.example/x', events: ['audit.ready'] })
      return json(201, { id: 'e2', url: 'https://h.example/x', events: ['audit.ready'], createdAt: 'c', secret: 'whsec_abc' })
    }) as never)
    expect(ok).toMatchObject({ ok: true, secret: 'whsec_abc', id: 'e2' })
    const bad = await createWebhook({ url: 'http://x', events: ['audit.ready'] }, auth, (async () => json(400, { error: 'url_not_allowed', reason: 'not_https' })) as never)
    expect(bad).toEqual({ ok: false, error: 'url_not_allowed', reason: 'not_https' })
    const full = await createWebhook({ url: 'https://h.example/y', events: ['audit.ready'] }, auth, (async () => json(409, { error: 'too_many_endpoints', limit: 5 })) as never)
    expect(full).toEqual({ ok: false, error: 'too_many_endpoints', reason: undefined })
  })
  it('deleteWebhook, sendTestEvent and listDeliveries use the documented routes', async () => {
    const calls: string[] = []
    const f = (async (u: string, init: RequestInit) => {
      calls.push(`${init.method ?? 'GET'} ${String(u).replace(/^.*\/webhooks/, '/webhooks')}`)
      return String(u).endsWith('/deliveries') ? json(200, { deliveries: [] }) : json(String(u).endsWith('/test') ? 202 : 200, { success: true, deliveryId: 'd9' })
    }) as never
    expect(await deleteWebhook('e 1', auth, f)).toEqual({ ok: true })
    expect(await sendTestEvent('e1', auth, f)).toEqual({ ok: true })
    expect(await listDeliveries(auth, f)).toEqual({ ok: true, deliveries: [] })
    expect(calls).toEqual(['DELETE /webhooks/e%201', 'POST /webhooks/e1/test', 'GET /webhooks/deliveries'])
  })
  it('a failed call reports the error code, not a thrown error', async () => {
    expect(await sendTestEvent('e1', auth, (async () => json(429, { error: 'too_many_pending_tests' })) as never)).toEqual({ ok: false, error: 'too_many_pending_tests' })
    expect(await listWebhooks(auth, (async () => new Response('nope', { status: 500 })) as never)).toEqual({ ok: false, error: 'http_500' })
  })
})
