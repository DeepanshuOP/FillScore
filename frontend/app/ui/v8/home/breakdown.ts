/**
 * "Where the cost came from" as a signed bar: the three served parts (execution, unfilled orders, fees) on one axis around a labelled 0,
 * negative to the left and positive to the right, then a table of the same parts with the total. The words and figures are the strings
 * `describeStrip` and `money` produce from the served `/audit/orders-summary`; this file only places the served values on an axis
 * (layout) and prints the sign of each one. Nothing is added up: the total is the served `strip.totalUsd`.
 */
import { describeStrip, type StripKey } from '../../../dashboard/costStrip'
import { money } from '../../../lib/format'

export type Seg = { left: number; width: number } | null

/**
 * One axis as fractions of the track width. A negative value hangs left of the zero, a positive one extends right of it; parts of the
 * same sign stack outwards from the zero in the order given. A part with no value (null) has no segment.
 */
export function divergingLayout(values: Array<number | null>): { zero: number; segs: Seg[] } {
  const nums = values.filter((v): v is number => v !== null)
  const neg = nums.filter((v) => v < 0).reduce((s, v) => s - v, 0)
  const pos = nums.filter((v) => v > 0).reduce((s, v) => s + v, 0)
  const span = neg + pos
  if (span === 0) return { zero: 0, segs: values.map((v) => (v === null ? null : { left: 0, width: 0 })) }
  const zero = neg / span
  let nextNeg = zero
  let nextPos = zero
  const segs = values.map((v): Seg => {
    if (v === null) return null
    const w = Math.abs(v) / span
    if (v < 0) { nextNeg -= w; return { left: nextNeg, width: w } }
    if (v > 0) { const left = nextPos; nextPos += w; return { left, width: w } }
    return { left: zero, width: 0 }
  })
  return { zero, segs }
}

/** The served amount with its sign printed: a gain keeps the true minus, a cost gets a plus; zero and "<$0.01" stay as served. */
export function signed(amount: string, usd: number): string {
  return usd > 0 && !amount.startsWith('<') && !amount.startsWith('+') ? `+${amount}` : amount
}

export type BreakdownRow = { key: StripKey; label: string; caption: string | null; text: string | null; usd: number | null }
export type Breakdown = {
  rows: BreakdownRow[]
  total: string
  bar: { zero: number; segs: Array<{ left: number; width: number; text: string } | null> }
  name: string
}

export function describeBreakdown(body: unknown, feesNotMeasured: boolean): Breakdown | null {
  const strip = describeStrip(body, feesNotMeasured)
  const totalUsd = (body as { strip?: { totalUsd?: unknown } } | null)?.strip?.totalUsd
  if (!strip || typeof totalUsd !== 'number') return null
  const total = money(totalUsd)
  if (total === null) return null
  const rows = strip.parts.map((p): BreakdownRow => {
    const measured = p.amount !== 'insufficient data'
    return { key: p.key, label: p.label, caption: p.caption, text: measured ? signed(p.amount, p.usd) : null, usd: measured ? p.usd : null }
  })
  const lay = divergingLayout(rows.map((r) => r.usd))
  const segs = lay.segs.map((s, i) => (s && rows[i].text !== null ? { left: s.left, width: s.width, text: rows[i].text as string } : null))
  const name = `${rows.map((r) => `${r.label} ${r.text ?? 'insufficient data'}`).join('; ')}; total ${total}`
  return { rows, total, bar: { zero: lay.zero, segs }, name }
}
