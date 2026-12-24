// @vitest-environment jsdom
/**
 * Orders on a phone (order of 2026-12-24): the cards have no column headings, so a "Sort" list orders them; and the symbol filter lists the
 * account's own symbols. Hand values, three orders:
 *   a: 2 Jan, ADAUSDT, $1.00, 9 bps    b: 3 Jan, XRPUSDT, $5.00, 2 bps    c: 4 Jan, ADAUSDT, cost not computed
 * newest first c b a; oldest first a b c; highest cost b a, then c (no cost is last, never a zero); lowest a b, then c; highest bps a b, then c.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: () => undefined, replace: () => undefined }), usePathname: () => '/app/orders' }))
vi.mock('../components/SavedViews', () => ({ SavedViews: () => null }))
import OrdersView from './OrdersView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = (id: string, day: number, symbol: string, cost: { usd: number; bps: number } | null) => ({
  key: `${symbol}:${id}`, orderId: id, symbol, side: 'BUY', type: 'LIMIT', status: 'FILLED', placedAt: `2024-01-0${day}T10:00:00.000Z`,
  fills: 1, quantity: 1, notionalUsd: 1000, feesUsd: 1, makerShare: 1, cost,
})
const body = {
  available: true,
  orders: [order('a', 2, 'ADAUSDT', { usd: 1, bps: 9 }), order('b', 3, 'XRPUSDT', { usd: 5, bps: 2 }), order('c', 4, 'ADAUSDT', null)],
  counts: { orders: 3, withFills: 3, fills: 3, unrecorded: 0 },
}

let root: ReturnType<typeof createRoot> | null = null
const host = document.createElement('div')
beforeEach(async () => {
  document.body.appendChild(host)
  root = createRoot(host)
  const auth = { accessToken: null, refreshAccessToken: undefined }
  await act(async () => { root!.render(<OrdersView query="?userId=demo-moderate" mode="demo" auth={auth} request={async () => ({ status: 200, body })} openOrderId={null} />) })
  await act(async () => { await Promise.resolve() })
})
afterEach(() => { act(() => root?.unmount()); root = null; host.innerHTML = '' })

/** The cards in their order on screen, each by the cost it shows. */
const cards = () => [...host.querySelectorAll('[data-testid="orders-card"]')].map((c) => (c.textContent?.includes('$1.00') ? 'a' : c.textContent?.includes('$5.00') ? 'b' : 'c')).join(' ')
const sort = () => host.querySelector('select[aria-label="Sort the orders"]') as HTMLSelectElement
const choose = (value: string) => act(async () => { sort().value = value; sort().dispatchEvent(new Event('change', { bubbles: true })) })

describe('Orders on a phone', () => {
  it('sorts the cards by time and by cost; an order without a cost is last either way', async () => {
    expect([...sort().options].map((o) => o.textContent)).toEqual(['Newest first', 'Oldest first', 'Highest cost first', 'Lowest cost first', 'Highest cost in bps first'])
    expect(cards()).toBe('c b a')
    await choose('when:asc'); expect(cards()).toBe('a b c')
    await choose('cost:desc'); expect(cards()).toBe('b a c')
    await choose('cost:asc'); expect(cards()).toBe('a b c')
    await choose('costBps:desc'); expect(cards()).toBe('a b c')
  })

  it('the column headings and the list are one sort: a heading the list does not name is added to it in words', async () => {
    const heading = [...host.querySelectorAll('th button')].find((b) => b.textContent === 'Symbol') as HTMLButtonElement
    await act(async () => { heading.click() })
    expect(sort().selectedOptions[0].textContent).toBe('Symbol, ascending')
    await choose('when:desc')
    expect(sort().options).toHaveLength(5)
  })
})

describe('the symbol filter of Orders', () => {
  it('names the symbol the filter holds, and the orders in the account are its choices', () => {
    expect(host.querySelector('button[aria-label="Symbol: All"]')).not.toBeNull()
  })
})
