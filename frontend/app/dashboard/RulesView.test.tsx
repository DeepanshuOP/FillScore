// @vitest-environment jsdom
/**
 * Live-site fixes, step 3 (2026-12-03): the Flagged orders header read "25 of 245 measured orders met a rule" while the states added up to
 * 20 and 20 were listed. The header count, the sum of the states and the number of orders reachable in the list are now one number, and
 * a list longer than a page has "Show more". Hand values: 21 flagged orders, a first page of 20, one more on the second page; the
 * served states are open 21, reviewed 0, dismissed 0 (sum 21 = total 21 = 20 + 1 reachable).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import RulesView from './RulesView'
import { queueMore } from './explainView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (n: number) => ({ orderId: `c${n}`, symbol: 'BTCUSDT', rules: ['high-total-cost'], finding: `Order c${n} cost a lot.`, usd: n, totalBps: n, state: 'open' })
const ALL = Array.from({ length: 21 }, (_, i) => item(210 - i))              // c210 .. c190
const base = { total: 21, checked: 210, skipped: 0, thresholds: { minOrders: 20, p90TotalBps: 189.1 }, note: null, reviewCounts: { open: 21, reviewed: 0, dismissed: 0 }, listed: 21, limit: 20 }

function server(listed = 21) {
  const calls: string[] = []
  const request = async (path: string) => {
    calls.push(path)
    const offset = Number(/[?&]offset=(\d+)/.exec(path)?.[1] ?? 0)
    return { status: 200, body: { ...base, listed, items: ALL.slice(0, listed).slice(offset, offset + 20), offset } }
  }
  return { request, calls }
}

let root: ReturnType<typeof createRoot> | null = null
const host = document.createElement('div')
afterEach(() => { act(() => root?.unmount()); root = null; host.innerHTML = '' })

async function mount(request: (p: string) => Promise<{ status: number; body: unknown }>) {
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root!.render(<RulesView query="?userId=demo-moderate" readOnly request={request} />) })
  await act(async () => { await Promise.resolve() })
}
const items = () => host.querySelectorAll('[data-testid="explain-item"]').length
const moreButton = () => [...host.querySelectorAll('button')].find((b) => /Show more/.test(b.textContent ?? ''))
const stateNumbers = () => [...host.querySelectorAll('dl[aria-label="Review states"] dd')].map((d) => Number(d.textContent))

describe('Flagged orders: the header count, the states and the list are one number', () => {
  it('the header says 21, the states add up to 21, 20 are listed and "Show more" reaches the 21st', async () => {
    const { request, calls } = server()
    await mount(request)
    expect(host.textContent).toContain('21 of 210 measured orders met a rule')
    expect(stateNumbers().reduce((a, b) => a + b, 0)).toBe(21)
    expect(items()).toBe(20)
    const more = moreButton()
    expect(more?.textContent).toContain('1 more')
    await act(async () => { more!.click() })
    await act(async () => { await Promise.resolve() })
    expect(calls.at(-1)).toContain('offset=20')
    expect(items()).toBe(21)                                                      // reachable = header = states
    expect(moreButton()).toBeUndefined()
    expect(host.querySelector('[data-testid="explain-item"]:last-child')?.textContent).toContain('c190')   // the order the old cap cut
  })

  it('no "Show more" when the whole list fits the page', async () => {
    await mount(server(5).request)
    expect(items()).toBe(5)
    expect(moreButton()).toBeUndefined()
  })
})

/**
 * The rule filter (order of 2026-12-24): each rule above the list is a button. Hand values: 21 flagged orders, 3 of them unfilled, 18 with a
 * high total cost, none above the expected interval. The server cuts the list by rule; the header, the states and the counts stay.
 */
describe('filter by rule', () => {
  const ruleCounts = { 'above-expected-interval': 0, 'unfilled-cost': 3, 'high-total-cost': 18 }
  const calls: string[] = []
  const request = async (path: string) => {
    calls.push(path)
    const rule = /[?&]rule=([a-z-]+)/.exec(path)?.[1]
    const listed = rule ? ruleCounts[rule as keyof typeof ruleCounts] : 21
    return { status: 200, body: { ...base, ruleCounts, listed, offset: 0, items: ALL.slice(0, Math.min(listed, 20)).map((i) => ({ ...i, rules: [rule ?? 'high-total-cost'] })) } }
  }
  const rule = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="rule-facts"] button')].find((b) => b.textContent?.includes(name))!
  const click = async (b: HTMLButtonElement) => { await act(async () => { b.click() }); await act(async () => { await Promise.resolve() }) }

  it('a rule lists its own orders, says how many of all, and gives the whole list back', async () => {
    await mount(request)
    expect(rule('Unfilled order').getAttribute('aria-pressed')).toBe('false')
    await click(rule('Unfilled order'))
    expect(calls.at(-1)).toContain('rule=unfilled-cost')
    expect(rule('Unfilled order').getAttribute('aria-pressed')).toBe('true')
    expect(items()).toBe(3)
    expect(host.querySelector('[data-testid="rule-filter"]')?.textContent).toContain('3 of 21 flagged orders met this rule: Unfilled order.')
    expect(host.textContent).toContain('21 of 210 measured orders met a rule')     // the header still counts all of them
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Show every rule')!)
    expect(calls.at(-1)).not.toContain('rule=')
    expect(items()).toBe(20)
    expect(host.querySelector('[data-testid="rule-filter"]')?.textContent).toBe('')
  })

  it('a second press gives the whole list back, and a rule no order met cannot be pressed', async () => {
    await mount(request)
    expect(rule('Above the expected interval').disabled).toBe(true)
    await click(rule('High total cost'))
    expect(items()).toBe(18)
    await click(rule('High total cost'))
    expect(items()).toBe(20)
  })
})

describe('queueMore', () => {
  it('is the served listed count minus what is loaded, in words; nothing when all are loaded or the server sent no count', () => {
    expect(queueMore({ ...base, items: [] }, 20)).toEqual({ remaining: 1, label: 'Show more (1 more)' })
    expect(queueMore({ ...base, listed: 45, items: [] }, 20)).toEqual({ remaining: 25, label: 'Show more (25 more)' })
    expect(queueMore({ ...base, items: [] }, 21)).toBeNull()
    expect(queueMore({ ...base, listed: undefined, items: [] }, 20)).toBeNull()
  })
})
