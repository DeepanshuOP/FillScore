// @vitest-environment jsdom
/**
 * Live-site fixes, step 6 (2026-12-03): the receipt of a cancelled order (no fills) says "No fills: the order did not trade" and prints only the
 * unfilled (modelled) line and the total, not a table of zero lines for execution, spread, impact and fees. An order with fills keeps all its lines.
 * Hand values: unfilled 12.5 bps of a 10,000 USD intent = 12.5 x 10,000 / 10,000 = $12.50; total the same; the other terms are 0.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { OrderReplay } from './OrderReplay'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const term = (key: string, label: string, bps: number, partOf?: string) => ({ key, label, bps, usd: bps, ...(partOf ? { partOf } : {}), source: { kind: 'order-measurement', field: `shortfall.${key}` } })
const decomposition = (unfilled: number) => [
  term('execution', 'Execution cost', 0), term('spread', 'Spread paid', 0, 'execution'), term('impactTiming', 'Impact and timing', 0, 'execution'),
  term('unfilled', 'Unfilled orders', unfilled), term('fees', 'Fees', 0), term('total', 'Total', unfilled),
]
const order = { orderId: 'o9', symbol: 'BTCUSDT', exchange: 'binance', type: 'LIMIT', side: 'BUY', quantity: 1, executedQuantity: 0, status: 'CANCELED', restingMs: 5000,
  createdAt: '2024-01-15T14:00:00.000Z', updatedAt: '2024-01-15T14:00:05.000Z' }
const body = (fills: unknown[]) => ({ order, fills, decomposition: fills.length ? decomposition(0).map((d) => ({ ...d, usd: d.key === 'unfilled' ? 12.5 : d.usd })) : decomposition(12.5), expectedCost: null, sources: [], notes: [] })

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = '' })

const asked: string[] = []
async function open(b: unknown, symbol: string | undefined = 'BTCUSDT', byId = false) {
  const host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  asked.length = 0
  const request = async (path: string) => { asked.push(path); return { status: 200, body: b } }
  await act(async () => { root!.render(<OrderReplay open onOpenChange={() => {}} orderId="o9" symbol={byId ? undefined : symbol} query="?userId=demo-moderate" request={request} demo />) })
  await act(async () => { await Promise.resolve() })
  return {
    all: document.querySelector('[data-testid="explain-replay"]')?.textContent ?? '',
    lines: document.querySelector('.fs-lines')?.textContent ?? '',       // the cost lines only (the Notes fold also holds glosses that name the terms)
    total: document.querySelector('.fs-totalline')?.textContent ?? '',
  }
}

// Order of 2026-12-24: an Ask answer names an order by its id only.
describe('the symbol of a receipt', () => {
  it('is asked for by id alone when it is not known, and the order\'s own symbol is shown', async () => {
    const r = await open(body([]), undefined, true)
    expect(asked).toEqual(['/audit/orders/o9/replay?userId=demo-moderate'])
    expect(r.all).toContain('BTCUSDT BUY LIMIT')
  })
  it('narrows the question when it is known, and an order that is not in the list is not asked for', async () => {
    await open(body([]))
    expect(asked).toEqual(['/audit/orders/o9/replay?userId=demo-moderate&symbol=BTCUSDT'])
    act(() => root!.unmount())
    const r = await open(body([]), '')
    expect(asked).toEqual([])
    expect(r.all).toContain('This order was not found for this account.')
  })
})

describe('the receipt of an order with no fills', () => {
  it('says it did not trade and prints only the unfilled (modelled) line and the total', async () => {
    const r = await open(body([]))
    expect(r.all).toContain('No fills: the order did not trade.')
    expect(r.lines).toContain('Unfilled orders (modelled)')
    expect(r.lines).toContain('$12.50')
    expect(r.total).toContain('TOTAL')
    expect(r.total).toContain('$12.50')
    for (const gone of ['Execution cost', 'Spread paid', 'Impact and timing', 'Fees (published rate)']) expect(r.lines, gone).not.toContain(gone)
  })
  it('an order with fills keeps every cost line', async () => {
    const fill = { time: '2024-01-15T14:00:01.000Z', price: 40000, quantity: 0.1, notional: 4000, feeUsd: 1, tradeId: 't1', isMaker: true }
    const r = await open(body([fill]))
    for (const kept of ['Execution cost', 'Spread paid', 'Impact and timing', 'Unfilled orders (modelled)', 'Fees (published rate)']) expect(r.lines, kept).toContain(kept)
    expect(r.all).not.toContain('No fills: the order did not trade.')
  })
})
