/**
 * Round tick values for a chart axis (design v5 correction: ticks at $0, $1, $2, never at odd values). Pure layout arithmetic over
 * the served domain; the ticks are positions on an axis, not findings. The step is 1, 2 or 5 times a power of ten, chosen so the
 * axis carries about `target` ticks; the ticks are the multiples of the step that lie inside [lo, hi] widened to the step.
 */
function niceStep(lo: number, hi: number, target: number): number {
  const raw = (hi - lo) / Math.max(1, target)
  const pow = 10 ** Math.floor(Math.log10(raw))
  const m = raw / pow
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow
}

export function niceTicks(lo: number, hi: number, target = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return Number.isFinite(lo) ? [lo] : []
  const step = niceStep(lo, hi, target)
  const first = Math.ceil(lo / step - 1e-9) * step
  const out: number[] = []
  const decimals = Math.max(0, -Math.floor(Math.log10(step)))   // review fix: no float noise such as 0.6000000000000001
  for (let k = Math.round(first / step); k * step <= hi + step * 1e-9; k++) out.push(+(k * step).toFixed(decimals) + 0)   // "+ 0" turns -0 into 0
  return out
}

/** Round steps of a clock axis, in ms: 1, 2, 5 times a power of ten up to 500 ms, then 1, 2, 5, 10, 15, 30 s and 1, 2, 5, 10, 30, 60 min. */
const TIME_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000, 3_600_000]

/** The step `niceTimeTicks` chooses for a range: the smallest round step at or above range / target. */
export function timeStep(lo: number, hi: number, target = 4): number {
  const raw = (hi - lo) / Math.max(1, target)
  return TIME_STEPS.find((s) => s >= raw) ?? TIME_STEPS[TIME_STEPS.length - 1]
}

/**
 * Tick positions (epoch ms) for a clock axis: the multiples of a round step inside [lo, hi], so a tick reads 14:00:00.200 or 14:00:15,
 * never 14:00:00.123. Layout arithmetic over the served range, like `niceTicks`.
 */
export function niceTimeTicks(lo: number, hi: number, target = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return []
  if (hi <= lo) return [lo]
  const step = timeStep(lo, hi, target)
  const out: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t)
  return out
}

/**
 * Clock ticks with at least `min` of them (design v5 step 2: the receipt chart's time axis carries 3 or more ticks however narrow the
 * fills' window is): the step of `timeStep(lo, hi, min)`, moved down the list of round steps until `min` multiples fit. A range too
 * narrow for the finest step to give `min` ticks returns the ticks it holds (never an invented one). Returns the step for `clockTick`.
 */
export function niceTimeTicksMin(lo: number, hi: number, min = 3): { ticks: number[]; step: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return { ticks: Number.isFinite(lo) ? [lo] : [], step: TIME_STEPS[0] }
  let i = TIME_STEPS.indexOf(timeStep(lo, hi, min))
  for (;;) {
    const step = TIME_STEPS[i]
    const ticks: number[] = []
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t)
    if (ticks.length >= min || i === 0) return { ticks, step }
    i--
  }
}

/** A tick label in UTC: milliseconds only when the step is under a second. */
export function clockTick(t: number, step: number): string {
  const s = new Date(t).toISOString().slice(11, 23)
  return step < 1000 ? s : s.slice(0, 8)
}

/**
 * The decimals a price axis prints: the most decimals any stored price uses. Trade prices are multiples of the symbol's tick size, so
 * the decimals they use are the tick's (the tick size itself is not stored). No price: 2.
 */
export function priceDecimals(prices: readonly number[]): number {
  let max = -1
  for (const p of prices) {
    if (!Number.isFinite(p)) continue
    const s = p.toFixed(8).replace(/0+$/, '')
    max = Math.max(max, s.endsWith('.') ? 0 : s.length - s.indexOf('.') - 1)
  }
  return max < 0 ? 2 : max
}

/**
 * The price axis of the receipt chart: the served prices padded by 10% of their span (at least one tick) so no mark sits on an edge,
 * with round steps (1, 2 or 5 times a power of ten) that are never below the tick size, so every tick is a multiple of it. The tick
 * size is 10^-decimals (the decimals the stored trades use, see `priceDecimals`). Layout arithmetic over served values; nothing is
 * summed or averaged.
 */
export function priceAxis(prices: readonly number[], decimals: number): { domain: [number, number]; ticks: number[] } {
  const ps = prices.filter((p) => Number.isFinite(p))
  if (!ps.length) return { domain: [0, 1], ticks: [] }
  const tick = 10 ** -decimals
  const lo = Math.min(...ps), hi = Math.max(...ps)
  const pad = Math.max((hi - lo) * 0.1, tick)
  const step = Math.max(niceStep(lo - pad, hi + pad, 4), tick)
  const places = Math.max(decimals, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)))
  const round = (v: number) => +v.toFixed(places) + 0
  const first = Math.floor((lo - pad) / step + 1e-9), last = Math.ceil((hi + pad) / step - 1e-9)
  const ticks: number[] = []
  for (let k = first; k <= last; k++) ticks.push(round(k * step))
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks }
}

/** A time range widened by 8% of its span on each side (500 ms for a single instant), so the first and last mark are not on an edge. */
export function padRange(lo: number, hi: number): [number, number] {
  const pad = hi > lo ? (hi - lo) * 0.08 : 500
  return [lo - pad, hi + pad]
}

/** The axis range that holds the served domain and the zero line, widened to the tick step so the end ticks are round. */
export function niceDomain(lo: number, hi: number, target = 4): [number, number] {
  const a = Math.min(lo, 0), b = Math.max(hi, 0)
  const t = niceTicks(a, b, target)
  if (t.length < 2) return [a, b === a ? a + 1 : b]
  const step = t[1] - t[0]
  return [Math.floor(a / step + 1e-9) * step + 0, Math.ceil(b / step - 1e-9) * step + 0]   // the epsilons keep an exact multiple on its own tick
}
