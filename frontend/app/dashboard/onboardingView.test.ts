import { describe, expect, it } from 'vitest'
import { describeChecklist, type OnboardingBody } from './onboardingView'

/**
 * The checklist words what GET /api/account/onboarding served; it computes nothing. One test per state of the account. Hand values:
 * the count of orders is printed exactly as served (3 -> "3 orders measured"), the time exactly as served (2026-12-03T09:05:00.000Z ->
 * "Dec 3, 2026, 09:05 UTC"). Only the next step carries the one primary action; a step that is done carries none.
 */
const step = (key: string, done: boolean, extra: Record<string, unknown> = {}, optional = false) => ({ key, done, optional, ...extra })
const body = (over: Record<string, Record<string, unknown>> = {}, next: string | null = 'connectKey'): OnboardingBody => ({
  steps: [
    step('connectKey', false, { exchanges: [], ...over.connectKey }),
    step('firstSync', false, { state: 'none', finishedAt: null, ...over.firstSync }),
    step('firstMeasuredOrder', false, { measuredOrders: 0, ...over.firstMeasuredOrder }),
    step('firstSignedReport', false, { ...over.firstSignedReport }),
    step('exportCheck', false, { ...over.exportCheck }, true),
  ] as OnboardingBody['steps'],
  next: next as OnboardingBody['next'],
})
const line = (b: OnboardingBody, key: string) => describeChecklist(200, b).items.find((i) => i.key === key)!

describe('describeChecklist', () => {
  it('has the five steps in order, the last one optional', () => {
    const v = describeChecklist(200, body())
    expect(v.items.map((i) => [i.key, i.label, i.optional])).toEqual([
      ['connectKey', 'Connect a read-only key', false],
      ['firstSync', 'First sync finished', false],
      ['firstMeasuredOrder', 'First measured order', false],
      ['firstSignedReport', 'First signed report', false],
      ['exportCheck', 'Check an exchange export', true],
    ])
  })

  it('nothing done: the key step is next with the one primary action; the others have none', () => {
    const v = describeChecklist(200, body())
    expect(v.items.map((i) => i.status)).toEqual(['next', 'todo', 'todo', 'todo', 'optional'])
    expect(line(body(), 'connectKey').action).toEqual({ label: 'Connect an exchange', href: '/app/connect' })
    expect(v.items.filter((i) => i.primary).map((i) => i.key)).toEqual(['connectKey'])
    expect(line(body(), 'connectKey').detail).toContain('read-only')
    expect(line(body(), 'connectKey').detail).toContain('refused')
  })

  it('a connected key: ticked with the exchanges served; the first sync is next', () => {
    const b = body({ connectKey: { done: true, exchanges: ['binance', 'okx'] } }, 'firstSync')
    expect(line(b, 'connectKey')).toMatchObject({ status: 'done', detail: 'Connected: Binance, OKX.', action: null })
    expect(line(b, 'firstSync')).toMatchObject({ status: 'next', detail: 'No sync has run yet.', action: { label: 'Sync your orders', href: '/app/connect' } })
  })

  it('a sync that is running: still the next step, says so, offers no second sync', () => {
    const b = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { state: 'running' } }, 'firstSync')
    expect(line(b, 'firstSync')).toMatchObject({ status: 'next', detail: 'A sync is running.', action: null })
  })

  it('a finished sync: ticked with its time exactly as served', () => {
    const b = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { done: true, state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' } }, 'firstMeasuredOrder')
    expect(line(b, 'firstSync')).toMatchObject({ status: 'done', detail: 'Finished Dec 3, 2026, 09:05 UTC.', action: null })
  })

  it('a sync that finished in part says so', () => {
    const b = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { done: true, state: 'partial', finishedAt: '2026-12-03T09:05:00.000Z' } }, 'firstMeasuredOrder')
    expect(line(b, 'firstSync').detail).toBe('Finished in part Dec 3, 2026, 09:05 UTC.')
  })

  it('a sync that failed or needs attention is the next step with its own sentence', () => {
    const failed = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { state: 'failed' } }, 'firstSync')
    expect(line(failed, 'firstSync')).toMatchObject({ status: 'next', detail: 'The last sync did not finish.', action: { label: 'Sync your orders', href: '/app/connect' } })
    const attn = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { state: 'needs_attention' } }, 'firstSync')
    expect(line(attn, 'firstSync').detail).toBe('The last sync needs attention.')
  })

  it('no measured order yet after a sync: waiting, with the served count of 0 never printed as a figure', () => {
    const b = body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { done: true, state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' } }, 'firstMeasuredOrder')
    const l = line(b, 'firstMeasuredOrder')
    expect(l).toMatchObject({ status: 'next', detail: 'No order has been measured yet. Orders are measured against public trades after a sync.', action: { label: 'Sync again', href: '/app/connect' } })
    expect(l.detail).not.toMatch(/\b0\b/)
  })

  it('measured orders: ticked with the served count, singular and plural', () => {
    const mk = (n: number) => body({ connectKey: { done: true, exchanges: ['binance'] }, firstSync: { done: true, state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' }, firstMeasuredOrder: { done: true, measuredOrders: n } }, 'firstSignedReport')
    expect(line(mk(3), 'firstMeasuredOrder')).toMatchObject({ status: 'done', detail: '3 orders measured.', action: null })
    expect(line(mk(1), 'firstMeasuredOrder').detail).toBe('1 order measured.')
    expect(line(mk(3), 'firstSignedReport')).toMatchObject({ status: 'next', action: { label: 'Open Reports', href: '/app/reports' } })
  })

  it('a signed report: ticked; with the required steps done nothing is next and the optional step keeps its quiet link', () => {
    const b = body({
      connectKey: { done: true, exchanges: ['binance'] }, firstSync: { done: true, state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' },
      firstMeasuredOrder: { done: true, measuredOrders: 2 }, firstSignedReport: { done: true },
    }, null)
    const v = describeChecklist(200, b)
    expect(v.items.map((i) => i.status)).toEqual(['done', 'done', 'done', 'done', 'optional'])
    expect(v.items.some((i) => i.primary)).toBe(false)
    expect(line(b, 'exportCheck').action).toEqual({ label: 'Check an exchange export', href: '/app/check' })
  })

  it('a checked export: the optional step is ticked and has no link', () => {
    const b = body({ exportCheck: { done: true } })
    expect(line(b, 'exportCheck')).toMatchObject({ status: 'done', action: null })
  })

  it('an answer that cannot be read is "insufficient data", never a ticked or an empty list', () => {
    for (const [status, bad] of [[500, null], [200, {}], [200, { steps: 'x' }], [200, { steps: [], next: null }]] as const) {
      const v = describeChecklist(status, bad)
      expect(v.items).toEqual([])
      expect(v.unreadable).toBe('Insufficient data: the checklist could not be read.')
    }
    expect(describeChecklist(null, null)).toEqual({ items: [], unreadable: null })
  })
})
