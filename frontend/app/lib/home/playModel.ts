/**
 * The geometry of "Five minutes after one fill" (the public home): where a public print sits on a time axis that is stretched near the
 * fill, and how far along that axis a scroll position is. Layout only: nothing here makes a figure, every printed value is served text.
 *
 * The axis is a symmetric log centred on the fill: u(s) = sign(s) * ln(1 + |s|), with s in seconds from the fill, scaled so that the
 * window from 5 s before to 300 s after fills 0..1. Hand values: ln 6 = 1.7918, ln 301 = 5.7071, span 7.4989; the fill sits at
 * 1.7918 / 7.4989 = 0.2389; 1 s after at (1.7918 + 0.6931) / 7.4989 = 0.3314; 300 s after at 1.
 */
export const BEFORE_S = 5
export const AFTER_S = 300
const ln1p = Math.log1p
const LEFT = ln1p(BEFORE_S)
const SPAN = LEFT + ln1p(AFTER_S)

export function timeToX(seconds: number): number {
  const u = Math.sign(seconds) * ln1p(Math.abs(seconds))
  return Math.min(1, Math.max(0, (LEFT + u) / SPAN))
}

export type HorizonId = '1' | '15' | '60' | '300'
export const HORIZONS: ReadonlyArray<{ id: HorizonId; label: string; tick: string }> = [
  { id: '1', label: '1 second after', tick: '1 s' },
  { id: '15', label: '15 seconds after', tick: '15 s' },
  { id: '60', label: '1 minute after', tick: '1 min' },
  { id: '300', label: '5 minutes after', tick: '5 min' },
]
/** The stops of the story, as places on the axis: the fill, then the four horizons. */
export const STOPS: readonly number[] = [timeToX(0), ...HORIZONS.map((h) => timeToX(Number(h.id)))]

/** `pos` is the reader's place among the steps (0 = the first step, 1.5 = half way from the second to the third): the place on the axis. */
export function stopToX(pos: number): number {
  const p = Math.min(STOPS.length - 1, Math.max(0, pos))
  const i = Math.min(STOPS.length - 2, Math.floor(p))
  return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * (p - i)
}

export type PlayPoint = { x: number; y: number; buy: boolean }
/**
 * Prints as points in a unit box. In each of `bins` equal slices of the axis the lowest and the highest print are kept, in time order,
 * so the drawn line reaches every extreme the market reached.
 */
export function playPoints(ts: ArrayLike<number>, ticks: ArrayLike<number>, buy: ArrayLike<number>, fillMs: number, lo: number, hi: number, bins: number): PlayPoint[] {
  const slots = new Map<number, { min: number; max: number }>()
  for (let i = 0; i < ts.length; i++) {
    const b = Math.min(bins - 1, Math.floor(timeToX((ts[i] - fillMs) / 1000) * bins))
    const s = slots.get(b)
    if (!s) slots.set(b, { min: i, max: i })
    else { if (ticks[i] < ticks[s.min]) s.min = i; if (ticks[i] > ticks[s.max]) s.max = i }
  }
  const out: PlayPoint[] = []
  for (const b of [...slots.keys()].sort((a, z) => a - z)) {
    const { min, max } = slots.get(b)!
    for (const i of min === max ? [min] : min < max ? [min, max] : [max, min]) {
      out.push({ x: timeToX((ts[i] - fillMs) / 1000), y: (hi - ticks[i]) / (hi - lo), buy: buy[i] === 1 })
    }
  }
  return out
}

/** The left edge and width of a bar from `from` to `to` bps in a box that runs from -`limit` to +`limit`, as fractions. */
export function barBox(from: number, to: number, limit: number): { left: number; width: number } {
  return { left: (Math.min(from, to) + limit) / (2 * limit), width: Math.abs(to - from) / (2 * limit) }
}
