// @vitest-environment jsdom
/**
 * The checklist as drawn, state by state, over a server that answers GET /api/account/onboarding. Hand values: with k steps done the card has
 * exactly k ticked rows (data-status="done"); at most one primary action (the next required step) is on the card; a done step has no link.
 *   nothing done                -> 0 ticked, primary "Connect an exchange"
 *   key + finished sync         -> 2 ticked, next = First measured order, primary "Sync again"
 *   all four required done      -> 4 ticked, no primary action, the optional step keeps its quiet link
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OnboardingChecklist } from './OnboardingChecklist'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const S = (key: string, done: boolean, extra = {}, optional = false) => ({ key, done, optional, ...extra })
const BODIES = {
  none: { steps: [S('connectKey', false, { exchanges: [] }), S('firstSync', false, { state: 'none' }), S('firstMeasuredOrder', false, { measuredOrders: 0 }), S('firstSignedReport', false), S('exportCheck', false, {}, true)], next: 'connectKey' },
  synced: { steps: [S('connectKey', true, { exchanges: ['binance'] }), S('firstSync', true, { state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' }), S('firstMeasuredOrder', false, { measuredOrders: 0 }), S('firstSignedReport', false), S('exportCheck', false, {}, true)], next: 'firstMeasuredOrder' },
  all: { steps: [S('connectKey', true, { exchanges: ['binance'] }), S('firstSync', true, { state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' }), S('firstMeasuredOrder', true, { measuredOrders: 4 }), S('firstSignedReport', true), S('exportCheck', false, {}, true)], next: null },
}

let root: ReturnType<typeof createRoot> | null = null
const host = document.createElement('div')
afterEach(() => { act(() => root?.unmount()); root = null; host.innerHTML = ''; vi.unstubAllGlobals() })

async function mount(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root!.render(<OnboardingChecklist accessToken="tok" refreshAccessToken={async () => 'tok'} />) })
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  return fetchMock
}
const rows = (status?: string) => [...host.querySelectorAll('[data-step]')].filter((r) => !status || r.getAttribute('data-status') === status)
const links = () => [...host.querySelectorAll('[data-step] a')].map((a) => [a.closest('[data-step]')!.getAttribute('data-step'), a.textContent, a.getAttribute('href')])

describe('OnboardingChecklist', () => {
  it("asks the server for the account's step states with the session token", async () => {
    const f = await mount(200, BODIES.none)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/account\/onboarding$/)
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer tok')
  })

  it('nothing done: no tick, one primary action, the optional step has its quiet link', async () => {
    await mount(200, BODIES.none)
    expect(rows('done')).toHaveLength(0)
    expect(rows()).toHaveLength(5)
    expect(links()).toEqual([['connectKey', 'Connect an exchange', '/app/connect'], ['exportCheck', 'Check an exchange export', '/app/check']])
    expect(host.querySelectorAll('[data-step="connectKey"] a')[0].className).toContain('bg-ui-action')   // the primary button
    expect(host.querySelector('[data-step="exportCheck"] a')!.className).not.toContain('bg-ui-action')
  })

  it('a key and a finished sync: two ticked rows, the next step carries the action, ticked rows carry none', async () => {
    await mount(200, BODIES.synced)
    expect(rows('done').map((r) => r.getAttribute('data-step'))).toEqual(['connectKey', 'firstSync'])
    expect(rows('next').map((r) => r.getAttribute('data-step'))).toEqual(['firstMeasuredOrder'])
    expect(links().map((l) => l[0])).toEqual(['firstMeasuredOrder', 'exportCheck'])
    expect(host.textContent).toContain('Finished Dec 3, 2026, 09:05 UTC.')
  })

  it('all four required steps done: four ticks, no primary action, the optional link stays', async () => {
    await mount(200, BODIES.all)
    expect(rows('done')).toHaveLength(4)
    expect(host.querySelectorAll('a.bg-ui-action')).toHaveLength(0)
    expect(links()).toEqual([['exportCheck', 'Check an exchange export', '/app/check']])
    expect(host.textContent).toContain('4 orders measured.')
  })

  it('an unreadable answer prints insufficient data and no step', async () => {
    await mount(500, { error: 'x' })
    expect(rows()).toHaveLength(0)
    expect(host.querySelector('[data-testid="onboarding-unreadable"]')!.textContent).toBe('Insufficient data: the checklist could not be read.')
  })
})
