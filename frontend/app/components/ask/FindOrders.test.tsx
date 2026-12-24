// @vitest-environment jsdom
/**
 * "Find orders" (F03 UI): a question goes to POST /ml/query/plan; the plan is shown in words with chips; removing a chip or changing the sort
 * re-runs the EDITED PLAN through the same route with no question (no model); the orders and figures are the served ones.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FindOrders } from './FindOrders'
import { PLAN_COPY, type PlanApi } from '../../lib/queryPlan/planView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const result = { matched: 1, medianTotalBps: 4.5, thresholdMedianBps: 4.5, totalCostUsd: 1.85, scanned: 10, unmeasuredSkipped: 0, truncatedScan: false, measuredInScope: 4, insufficientData: false, medianBasis: 'x',
  shown: [{ orderId: 'o9', symbol: 'SOLUSDT', side: 'BUY', orderType: 'MARKET', status: 'FILLED', createdAt: '2024-01-02T23:15:00Z', notional: 1500, totalBps: 12.34, executionBps: 10, feesBps: 2.34, costUsd: 1.851 }] }
const plan = { symbol: 'SOLUSDT', side: 'BUY', cost: { metric: 'total_bps', op: 'gt', versus: 'median' }, sort: { by: 'total_bps', direction: 'desc' }, limit: 20 }
const ok: PlanApi = { mode: 'query_plan', plan, refused: false, invalid: false, reason: 'ok', inWords: 'Buy orders on SOLUSDT, with a total cost above the median, costliest first, at most 20.', n_calls: 1,
  provenance: 'synthetic-demo', availableFields: null, result,
  chips: [{ id: 'symbol', label: 'Symbol: SOLUSDT', field: 'symbol', value: 'SOLUSDT' }, { id: 'side', label: 'Side: BUY', field: 'side', value: 'BUY' },
    { id: 'cost', label: 'Total cost above the median', field: 'cost', value: plan.cost }, { id: 'sort', label: 'Sort: costliest first', field: 'sort', value: plan.sort }, { id: 'limit', label: 'At most 20', field: 'limit', value: 20 }] }

let root: ReturnType<typeof createRoot> | null = null
let host: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; vi.restoreAllMocks() })

function mount(replies: Array<{ status: number; body: unknown }>, props: Partial<Parameters<typeof FindOrders>[0]> = {}) {
  const queue = [...replies]
  const fetchMock = vi.fn(async () => { const r = queue.shift() ?? replies[replies.length - 1]; return new Response(JSON.stringify(r.body), { status: r.status }) })
  vi.stubGlobal('fetch', fetchMock)
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => { root!.render(<FindOrders mlBaseUrl="http://ml.test" demoId="demo-moderate" {...props} />) })
  return fetchMock
}
const body = (f: ReturnType<typeof vi.fn>, i: number) => JSON.parse((f.mock.calls[i] as unknown as [string, RequestInit])[1].body as string)

async function ask(text: string) {
  const input = host!.querySelector('input') as HTMLInputElement
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => { (host!.querySelector('[data-testid="plan-ask"]') as HTMLButtonElement).click() })
  await act(async () => { await Promise.resolve() })
}

describe('FindOrders', () => {
  it('posts the question with the demo id, shows the plan in words, its chips, the figures and the orders', async () => {
    const f = mount([{ status: 200, body: ok }])
    await ask('market buys on SOL that cost more than the median')
    expect(body(f, 0)).toEqual({ question: 'market buys on SOL that cost more than the median', userId: 'demo-moderate' })
    expect(host!.querySelector('[data-testid="plan-words"]')?.textContent).toBe(ok.inWords)
    expect([...host!.querySelectorAll('[data-testid="plan-chip"]')].map((c) => c.getAttribute('data-chip'))).toEqual(['symbol', 'side', 'cost', 'sort', 'limit'])
    const t = host!.textContent!
    expect(t).toContain('1 order matched, of 4 measured orders that fit the other filters.')
    expect(t).toContain('o9')
    expect(t).toContain('12.3 bps')
    expect(t).toContain('$1.85')
    expect(t).toContain(PLAN_COPY.demo)
  })

  it('an order in the list opens its receipt when the page can show one; without that it is plain text', async () => {
    const opened = vi.fn()
    mount([{ status: 200, body: ok }], { onOpenOrder: opened })
    await ask('q')
    const id = host!.querySelector('[data-testid="plan-table"] button') as HTMLButtonElement
    expect(id.getAttribute('aria-label')).toBe('Open the receipt of order o9')
    await act(async () => { id.click() })
    expect(opened).toHaveBeenCalledWith('o9', 'SOLUSDT')
    act(() => root!.unmount()); host!.remove()
    mount([{ status: 200, body: ok }])
    await ask('q')
    expect(host!.querySelector('[data-testid="plan-table"] button')).toBeNull()
  })

  it('removing a chip re-runs the edited plan with no question, and the limit chip has no remove button', async () => {
    const f = mount([{ status: 200, body: ok }, { status: 200, body: { ...ok, n_calls: 0 } }])
    await ask('q')
    expect(host!.querySelector('[data-testid="plan-chip"][data-chip="limit"] button')).toBeNull()
    await act(async () => { (host!.querySelector('[data-testid="plan-chip"][data-chip="symbol"] button') as HTMLButtonElement).click() })
    await act(async () => { await Promise.resolve() })
    const second = body(f, 1)
    expect(second.question).toBeUndefined()
    expect(second.userId).toBe('demo-moderate')
    expect(second.plan).toEqual({ side: 'BUY', cost: plan.cost, sort: plan.sort, limit: 20 })      // symbol removed, everything else as served
  })

  it('changing the limit or the sort re-runs the edited plan', async () => {
    const f = mount([{ status: 200, body: ok }, { status: 200, body: ok }, { status: 200, body: ok }])
    await ask('q')
    const limit = host!.querySelector('[data-testid="plan-limit"]') as HTMLSelectElement
    await act(async () => { limit.value = '50'; limit.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { await Promise.resolve() })
    expect(body(f, 1).plan.limit).toBe(50)
    const sort = host!.querySelector('[data-testid="plan-sort"]') as HTMLSelectElement
    await act(async () => { sort.value = 'cost_usd:asc'; sort.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { await Promise.resolve() })
    expect(body(f, 2).plan.sort).toEqual({ by: 'cost_usd', direction: 'asc' })
  })

  it('sends the token and no demo id for a signed-in account and labels its orders as its own', async () => {
    const f = mount([{ status: 200, body: { ...ok, provenance: 'real-user' } }], { accessToken: 'tok' })
    await ask('q')
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(body(f, 0)).toEqual({ question: 'q' })
    expect(host!.textContent).toContain(PLAN_COPY.real)
  })

  it('shows a refusal with the fields a plan can use, and runs nothing', async () => {
    mount([{ status: 200, body: { ...ok, plan: null, refused: true, reason: 'field_not_available', result: null, chips: [], inWords: null, availableFields: ['symbol', 'side'] } }])
    await ask('orders where I felt rushed')
    const r = host!.querySelector('[data-testid="plan-refused"]')!
    expect(r.textContent).toContain(PLAN_COPY.refusal.field_not_available)
    expect(r.textContent).toContain('symbol')
    expect(host!.querySelector('[data-testid="plan-chip"]')).toBeNull()
  })

  it('shows a fixed message when the service fails, never the server text', async () => {
    mount([{ status: 500, body: { detail: 'secret server text' } }])
    await ask('q')
    expect(host!.textContent).toContain(PLAN_COPY.failed)
    expect(host!.textContent).not.toContain('secret server text')
  })
})
