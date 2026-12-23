import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_CACHE_WINDOW_MS, createDemoCache, loadDemoInitial } from './demoInitial'

// Design v5 step 7: the first figures of a demo account are fetched on the server and sent in the page, so they do not wait for the
// browser to start, resolve the session and make three requests in a row. Only the three public demo ids use it: a signed-in account's
// figures keep the browser path (the session is not forwarded to the server, and no test covers forwarding it).
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const routes = (over: Record<string, Response | Error> = {}) => vi.fn(async (url: string) => {
  const path = new URL(url).pathname.replace(/^\/api/, '')
  const hit = over[path]
  if (hit instanceof Error) throw hit
  if (hit) return hit
  if (path === '/audit/score') return json({ userId: 'demo-aggressive', totalTrades: 3 })
  if (path === '/audit/v2') return json({ scoringVersion: 'v2.3.0', result: { grade: 'A', composite: 94.3497 } })
  if (path === '/audit/orders-summary') return json({ available: true, orders: { total: 5 } })
  return json(null, 404)
})
const vars = { BACKEND_PROXY_URL: 'http://api.test' }

afterEach(() => { vi.restoreAllMocks() })

describe('loadDemoInitial', () => {
  it('returns the three served bodies of a demo account, unchanged, asked for with its id', async () => {
    const f = routes()
    const r = await loadDemoInitial('demo-aggressive', f as never, vars)
    expect(r).toEqual({
      userId: 'demo-aggressive',
      audit: { userId: 'demo-aggressive', totalTrades: 3 },
      v2: { status: 200, body: { scoringVersion: 'v2.3.0', result: { grade: 'A', composite: 94.3497 } } },
      orders: { available: true, orders: { total: 5 } },
    })
    expect(f.mock.calls.map((c) => c[0]).sort()).toEqual([
      'http://api.test/api/audit/orders-summary?userId=demo-aggressive',
      'http://api.test/api/audit/score?userId=demo-aggressive',
      'http://api.test/api/audit/v2?userId=demo-aggressive',
    ])
  })

  // App polish, 2026-12-23: Home and Costs also get the daily costs and the five costliest orders, so no card of the first screen waits
  it('for Home and Costs it adds the daily costs and the five costliest orders, and a missing one is null, never a blocked page', async () => {
    const f = routes({ '/audit/cost-by-day': json({ available: true, days: [] }), '/audit/orders-ledger': new Error('timeout') })
    const r = await loadDemoInitial('demo-aggressive', f as never, vars, createDemoCache(), Date.now, true)
    expect(r?.days).toEqual({ available: true, days: [] })
    expect(r?.costliest).toBeNull()
    expect(r?.audit).toEqual({ userId: 'demo-aggressive', totalTrades: 3 })
    expect(f.mock.calls.map((c) => c[0])).toContain('http://api.test/api/audit/orders-ledger?userId=demo-aggressive&sort=cost&limit=5')
    expect(f).toHaveBeenCalledTimes(5)
  })

  it('asks for fresh answers every time: a cached copy would show a demo\'s old figures after its data changes', async () => {
    const f = routes()
    await loadDemoInitial('demo-moderate', f as never, vars)
    for (const call of f.mock.calls as unknown as Array<[string, RequestInit]>) expect(call[1].cache).toBe('no-store')
  })

  it('is null, and calls nothing, for an id that is not a visible demo account (a real account never loads on the server)', async () => {
    const f = routes()
    expect(await loadDemoInitial('demo-bybit', f as never, vars)).toBeNull()      // hidden demos stay hidden
    expect(await loadDemoInitial('someone-real', f as never, vars)).toBeNull()
    expect(await loadDemoInitial(null, f as never, vars)).toBeNull()
    expect(await loadDemoInitial(undefined, f as never, vars)).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it('is null when the score does not load (the page then loads in the browser as before), however the other two answer', async () => {
    expect(await loadDemoInitial('demo-moderate', routes({ '/audit/score': json({ error: 'x' }, 500) }) as never, vars)).toBeNull()
    expect(await loadDemoInitial('demo-moderate', routes({ '/audit/score': new Error('network') }) as never, vars)).toBeNull()
  })

  it('a missing measured score or orders summary never blocks the page: v2 keeps its status, orders become null', async () => {
    const r = await loadDemoInitial('demo-moderate', routes({ '/audit/v2': json({ error: 'no_v2_score' }, 404), '/audit/orders-summary': new Error('network') }) as never, vars)
    expect(r?.v2).toEqual({ status: 404, body: { error: 'no_v2_score' } })
    expect(r?.orders).toBeNull()
    expect(r?.audit).toEqual({ userId: 'demo-aggressive', totalTrades: 3 })
  })
})

// Orders of 2026-12-03, step 4. In production the server's demo fetch comes from Vercel's address, so every visitor's demo page load shares
// the backend's one bucket of 300 reads per 15 minutes (three reads per load). Demo data is fixed, so the server keeps each demo's three
// answers for a short window, keyed by the account and the deploy's commit (a new deploy never shows old data). Off in tests, in the e2e
// run (which reshapes the demo data between specs) and when the commit is unknown.
describe('the server-side demo cache', () => {
  const prod = { BACKEND_PROXY_URL: 'http://api.test', NODE_ENV: 'production', VERCEL_GIT_COMMIT_SHA: 'abc1234' }
  const SCORE = 'http://api.test/api/audit/score?userId=demo-moderate'
  const called = (f: ReturnType<typeof routes>) => f.mock.calls.length

  it('two loads of the same demo within the window reach the backend once (three reads, not six)', async () => {
    const cache = createDemoCache()
    const f = routes()
    const a = await loadDemoInitial('demo-moderate', f as never, prod, cache, () => 1_000)
    const b = await loadDemoInitial('demo-moderate', f as never, prod, cache, () => 1_000 + DEMO_CACHE_WINDOW_MS - 1)
    expect(called(f)).toBe(3)                                     // score, v2 and orders summary, once
    expect(b).toEqual(a)
    expect((f.mock.calls as unknown as Array<[string]>).filter((c) => c[0] === SCORE)).toHaveLength(1)
  })

  it('a different demo account reaches the backend again', async () => {
    const cache = createDemoCache()
    const f = routes()
    await loadDemoInitial('demo-moderate', f as never, prod, cache, () => 0)
    await loadDemoInitial('demo-aggressive', f as never, prod, cache, () => 0)
    expect(called(f)).toBe(6)
    expect((f.mock.calls as unknown as Array<[string]>).map((c) => c[0])).toContain('http://api.test/api/audit/score?userId=demo-aggressive')
  })

  it('loads that arrive together share one set of reads', async () => {
    const cache = createDemoCache()
    const f = routes()
    await Promise.all([1, 2, 3, 4].map(() => loadDemoInitial('demo-disciplined', f as never, prod, cache, () => 0)))
    expect(called(f)).toBe(3)
  })

  it('after the window it reads again (a demo whose data was replaced does not stay stale for long)', async () => {
    const cache = createDemoCache()
    const f = routes()
    await loadDemoInitial('demo-moderate', f as never, prod, cache, () => 0)
    await loadDemoInitial('demo-moderate', f as never, prod, cache, () => DEMO_CACHE_WINDOW_MS)
    expect(called(f)).toBe(6)
  })

  it('a new deploy (another commit) never shows the old deploy\'s data', async () => {
    const cache = createDemoCache()
    const f = routes()
    await loadDemoInitial('demo-moderate', f as never, prod, cache, () => 0)
    await loadDemoInitial('demo-moderate', f as never, { ...prod, VERCEL_GIT_COMMIT_SHA: 'def5678' }, cache, () => 1)
    expect(called(f)).toBe(6)
  })

  it('is off when NODE_ENV is test, when the e2e env is set, and when the commit is unknown', async () => {
    for (const vars of [{ ...prod, NODE_ENV: 'test' }, { ...prod, FILLSCORE_E2E: '1' }, { BACKEND_PROXY_URL: 'http://api.test', NODE_ENV: 'production' }]) {
      const cache = createDemoCache()
      const f = routes()
      await loadDemoInitial('demo-moderate', f as never, vars, cache, () => 0)
      await loadDemoInitial('demo-moderate', f as never, vars, cache, () => 0)
      expect(called(f), JSON.stringify(vars)).toBe(6)
    }
  })

  it('a load with a failure of the moment (a v2 server error, no orders summary) is not kept', async () => {
    const cache = createDemoCache()
    const flaky = routes({ '/audit/v2': json({ error: 'x' }, 503), '/audit/orders-summary': new Error('network') })
    await loadDemoInitial('demo-moderate', flaky as never, prod, cache, () => 0)
    const good = routes()
    await loadDemoInitial('demo-moderate', good as never, prod, cache, () => 1)
    expect(called(good)).toBe(3)
    // but a v2 that is plainly absent (404: no measured score for this demo) is an answer, and is kept
    const c2 = createDemoCache()
    const none = routes({ '/audit/v2': json({ error: 'no_v2_score' }, 404) })
    await loadDemoInitial('demo-moderate', none as never, prod, c2, () => 0)
    await loadDemoInitial('demo-moderate', none as never, prod, c2, () => 1)
    expect(called(none)).toBe(3)
  })

  it('a load that failed is not kept: the next one asks the backend again', async () => {
    const cache = createDemoCache()
    const bad = routes({ '/audit/score': json({ error: 'x' }, 500) })
    expect(await loadDemoInitial('demo-moderate', bad as never, prod, cache, () => 0)).toBeNull()
    const good = routes()
    expect(await loadDemoInitial('demo-moderate', good as never, prod, cache, () => 1)).not.toBeNull()
    expect(called(good)).toBe(3)
  })
})
