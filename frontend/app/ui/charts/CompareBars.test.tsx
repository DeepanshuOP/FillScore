/**
 * Every group shares one plot: the same column widths on each row and on the axis. A negative group used to print its value over the order
 * count, and a row with a wider count had a zero line of its own. The figures are the served ones; no text is drawn inside the plot.
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CompareBars } from './CompareBars'
import type { RankRow } from '../../dashboard/rankingsView'

const row = (key: string, n: number, median: number, low: number, high: number) => ({ key, n, median, low, high, tie: null }) as unknown as RankRow

describe('CompareBars', () => {
  const html = renderToStaticMarkup(<CompareBars level={0.9} rows={[row('SOLUSDT', 26, -0.5, -0.53, -0.46), row('BTCUSDT', 1091, 0.2, 0.1, 0.3)]} />)
  it('one set of columns for both rows and the axis', () => {
    const columns = [...html.matchAll(/grid-cols-\[[^\]]+\]/g)].map((m) => m[0])
    expect(columns).toHaveLength(3)
    expect(new Set(columns).size).toBe(1)
    expect(columns[0]).not.toContain('auto')
  })
  it('the value stands beside the plot, not in it', () => {
    expect(html).not.toContain('<text')
    expect(html).toContain('−0.5 bps</span>')
    expect(html).toContain('1091 orders</span>')
  })
})
