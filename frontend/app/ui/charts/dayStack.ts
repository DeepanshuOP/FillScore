import { niceDomain, niceTicks } from './ticks'

/**
 * Where the segments of "Cost per day" sit (app polish, 2026-12-23). Pure layout over served values: every position is a fraction of the
 * plot height from its top, and no figure that is printed comes from here. A day's parts stack outwards from the zero line, costs up and
 * gains down. A day whose total is served but one of whose parts is not is one plain column of the total.
 */
export type PartKey = 'fees' | 'unfilled' | 'execution'
export const PART_ORDER: readonly PartKey[] = ['fees', 'unfilled', 'execution']
export interface StackDay { total: number | null; fees: number | null; unfilled: number | null; execution: number | null; prev: number | null }
export interface Span { top: number; height: number }
export interface StackBox extends Span { key: PartKey | 'total' }
export interface DayStack { zero: number; ticks: Array<{ usd: number; top: number }>; days: Array<{ boxes: StackBox[]; prev: Span | null }> }

type Piece = { key: PartKey | 'total'; usd: number }
function pieces(d: StackDay): Piece[] {
  if (d.total === null) return []
  const parts = PART_ORDER.map((key) => ({ key, usd: d[key] }))
  if (parts.some((p) => p.usd === null)) return [{ key: 'total', usd: d.total }]
  return (parts as Piece[]).filter((p) => p.usd !== 0)
}

export function dayStack(rows: StackDay[], compare: boolean): DayStack {
  const stacks = rows.map(pieces)
  const prevs = rows.map((r) => (compare ? r.prev : null))
  let up = 0, down = 0
  for (const s of stacks) {
    up = Math.max(up, s.reduce((a, p) => a + Math.max(p.usd, 0), 0))
    down = Math.max(down, s.reduce((a, p) => a + Math.max(-p.usd, 0), 0))
  }
  for (const p of prevs) if (p !== null) { up = Math.max(up, p); down = Math.max(down, -p) }
  if (up === 0 && down === 0) return { zero: 1, ticks: [{ usd: 0, top: 1 }], days: rows.map(() => ({ boxes: [], prev: null })) }

  // a gain of a few cents under columns of dollars gets a sliver under the zero line, not a whole tick step of empty plot
  let [lo, hi] = niceDomain(-down, up)
  if (down > 0 && down <= niceDomain(0, up)[1] * 0.08) { hi = niceDomain(0, up)[1]; lo = -Math.max(down, hi * 0.02) }
  const span = hi - lo
  const at = (usd: number) => (hi - usd) / span
  const box = (from: number, to: number): Span => ({ top: at(Math.max(from, to)), height: Math.abs(to - from) / span })
  return {
    zero: at(0),
    ticks: niceTicks(lo, hi).map((usd) => ({ usd, top: at(usd) })),
    days: stacks.map((s, i) => {
      let above = 0, below = 0
      const boxes = s.map((p): StackBox => {
        const from = p.usd > 0 ? above : below
        const to = from + p.usd
        if (p.usd > 0) above = to; else below = to
        return { key: p.key, ...box(from, to) }
      })
      const prev = prevs[i]
      return { boxes, prev: prev ? box(0, prev) : null }
    }),
  }
}
