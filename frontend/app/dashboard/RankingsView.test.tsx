// @vitest-environment jsdom
/**
 * Live-site fixes, step 6 (2026-12-03): Comparisons states in one line that execution cost rounds to 0.0 bps in every group (instead of a chart
 * of identical zeros), with the table still available. A page with real differences keeps its chart and has no such line.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import RankingsView from './RankingsView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const g = (key: string, median: number, low: number, high: number) => ({ key, n: 30, median, low, high, status: 'ranked', rank: 1, tiedWith: [] as string[] })
const rankings = (...groups: ReturnType<typeof g>[]) => ({ by: 'symbol', level: 0.9, minOrders: 20, groups })
const LINE = 'Execution cost rounds to 0.0 bps in every group; total cost includes fees.'

let root: ReturnType<typeof createRoot> | null = null
const host = document.createElement('div')
afterEach(() => { act(() => root?.unmount()); root = null; host.innerHTML = '' })

async function mount(body: unknown) {
  document.body.appendChild(host)
  root = createRoot(host)
  const request = async (path: string) => (path.includes('rankings') ? { status: 200, body } : { status: 404, body: null })
  await act(async () => { root!.render(<RankingsView query="?userId=demo-moderate" request={request} />) })
  await act(async () => { await Promise.resolve() })
}

describe('Comparisons when every group rounds to 0.0 bps', () => {
  it('prints the one line, draws no chart, and keeps the table available', async () => {
    await mount(rankings(g('BTCUSDT', 0, 0, 0), g('ETHUSDT', 0.02, -0.03, 0.04)))
    expect(host.querySelector('[data-testid="compare-all-zero"]')?.textContent).toBe(LINE)
    expect(host.querySelector('[data-testid="compare-bars"]')).toBeNull()
    const toggle = [...host.querySelectorAll('button, summary')].find((b) => /Show the same values as a table/.test(b.textContent ?? '')) as HTMLElement | undefined
    expect(toggle).toBeDefined()                                        // the table is one click away ...
    await act(async () => { toggle!.click() })
    expect(host.querySelector('table')?.textContent).toContain('BTCUSDT')   // ... and lists the groups
    expect(host.querySelector('table')?.textContent).toContain('ETHUSDT')
  })
  it('with a real difference: the chart, and no such line', async () => {
    await mount(rankings(g('BTCUSDT', 0, 0, 0), g('ETHUSDT', 1.5, 1.0, 2.0)))
    expect(host.querySelector('[data-testid="compare-all-zero"]')).toBeNull()
    expect(host.querySelector('[data-testid="compare-bars"]')).not.toBeNull()
  })
})
