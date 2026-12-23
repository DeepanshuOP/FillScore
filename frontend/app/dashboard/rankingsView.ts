/**
 * View model of the rankings chart (dot and interval per group). Pure; every number comes from GET /api/audit/rankings
 * (backend rankWithNoise: rank = 1 + the number of ranked groups whose interval lies entirely below this one's, so the
 * cheapest interval is always rank 1 and overlapping intervals share a rank). This file only orders and labels.
 */
import { bps } from '../lib/format'
import type { RankingsApi } from './explainView'

export interface RankRow { key: string; n: number; median: number; low: number; high: number; rank: number; tie: string | null }
export interface RankPlotView {
  ranked: RankRow[]
  tooFew: Array<{ key: string; n: number; text: string }>
  domain: [number, number] | null
  empty: string | null
  /** True when at least one group is ranked and every ranked group's median and interval print as 0.0 bps (one decimal): a chart of
   *  identical zeros says nothing, so the page states it in one line and keeps the table. */
  allZero: boolean
  level: number
  minOrders: number
}

/**
 * The page's answer in one sentence: which group had the lowest and which the highest median. A group is named only when it stands apart
 * from every other one: a different printed value and a 90% interval that overlaps none of theirs. Otherwise the groups at that end are
 * said to be too close to separate. It claims no reason for a difference.
 */
export function rankAnswer(v: RankPlotView): string | null {
  if (!v.ranked.length) return null
  const byMedian = [...v.ranked].sort((a, b) => a.median - b.median)
  const low = byMedian[0], high = byMedian[byMedian.length - 1]
  if (byMedian.length === 1) return `${low.key} is the only group with enough orders: its median execution cost was ${bps(low.median)}.`
  if (byMedian.every((r) => bps(r.median) === bps(low.median))) return `Every median rounds to ${bps(low.median)}, so the groups were too close to separate.`
  if (tooClose(low, high)) return `The ${Math.round(v.level * 100)}% intervals of the lowest and the highest median overlap, so they were too close to separate.`
  const atLow = byMedian.filter((r) => tooClose(r, low)), atHigh = byMedian.filter((r) => tooClose(r, high))
  const lowest = 'the lowest median execution cost'
  if (atLow.length > 1 && atHigh.length > 1) return `${names(atLow)} were too close to separate for ${lowest}, and ${names(atHigh)} for the highest.`
  if (atLow.length > 1) return `${names(atLow)} were too close to separate for ${lowest}. ${high.key} had the highest, ${bps(high.median)}.`
  const first = `${low.key} had ${lowest}, ${bps(low.median)}.`
  return atHigh.length > 1 ? `${first} ${names(atHigh)} were too close to separate for the highest.` : `${first} ${high.key} had the highest, ${bps(high.median)}.`
}

/** Two groups the page does not tell apart: the same printed median, or intervals that share a value. A group is always close to itself. */
const tooClose = (a: RankRow, b: RankRow) => bps(a.median) === bps(b.median) || (a.low <= b.high && b.low <= a.high)
const names = (rows: RankRow[]) => (rows.length > 3 ? `${rows.length} groups` : rows.map((r) => r.key).join(', ').replace(/, ([^,]+)$/, ' and $1'))

/** A value that prints as 0.0 bps at one decimal (a tiny negative included: the page never prints "-0.0"). */
const roundsToZero = (v: number) => Number(v.toFixed(1)) === 0

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function describeRankPlot(body: RankingsApi): RankPlotView {
  const base = { level: body.level, minOrders: body.minOrders }
  if (!body.groups.length) return { ranked: [], tooFew: [], domain: null, empty: 'Insufficient data: no measured orders.', allZero: false, ...base }
  const ranked: RankRow[] = body.groups
    .filter((g) => g.status === 'ranked' && num(g.rank) && g.rank >= 1 && num(g.median) && num(g.low) && num(g.high))
    .map((g) => ({ key: g.key, n: g.n, median: g.median as number, low: g.low as number, high: g.high as number, rank: g.rank as number,
      tie: g.tiedWith.length ? `not distinguishable from ${g.tiedWith.join(', ')}` : null }))
    .sort((a, b) => a.rank - b.rank || a.median - b.median)
  const rankedKeys = new Set(ranked.map((r) => r.key))
  const tooFew = body.groups.filter((g) => !rankedKeys.has(g.key))
    .map((g) => ({ key: g.key, n: g.n, text: `too few to tell (${g.n} orders; ${body.minOrders} are needed)` }))
  const domain: [number, number] | null = ranked.length
    ? [Math.min(...ranked.map((r) => r.low)), Math.max(...ranked.map((r) => r.high))] : null
  const allZero = ranked.length > 0 && ranked.every((r) => roundsToZero(r.median) && roundsToZero(r.low) && roundsToZero(r.high))
  return { ranked, tooFew, domain, empty: null, allZero, ...base }
}
