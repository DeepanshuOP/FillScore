import type { Density, Prints } from './decode'
import { nearestIndex } from './geometry'

/**
 * The one price line of the Trade Inspector. The stored tiles overlap: a day in columns of 2.5 minutes, two hours in columns of 15 seconds,
 * and single trades around the fill. This joins them into one list in time order, each stretch of time taken from the finest tile that
 * holds it, so every zoom draws the same line with all the detail that is stored, and there is never a second line to fade over it.
 *
 * Every step has a lowest, a highest and an average price: all the same for a single trade, those of the column for a density tile. While a
 * column is about a pixel wide, its range is the thickness of the line. Magnified, the line closes in on the average and the range stays
 * behind it as a pale band. A tile does not say which extreme came first, so a zigzag between them would show moves nobody measured.
 */
export type LineTile =
  | { kind: 'prints'; prints: Prints }
  | { kind: 'density'; cells: Density; grid: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number } }
/** `ms` is how long a step lasts: the width of its column, 0 for a single trade. */
export type PriceLine = { t: Float64Array; lo: Float64Array; hi: Float64Array; avg: Float64Array; ms: Float64Array }

/** The tiles of the line, from the finest to the coarsest. The first two together hold every single trade that is stored. */
export const LINE_TILES = ['act34', 'prints1min', 'prints10s', 'hour2h', 'day24h'] as const

type Step = [t: number, lo: number, hi: number, avg: number, ms: number]
type Span = [number, number]
const inAny = (t: number, spans: Span[]) => spans.some(([a, b]) => t >= a && t <= b)

/** One step for each time column, in its middle: its lowest and highest price row (their middles) and the average, weighted by the number of trades. */
function columnSteps({ cells, grid }: Extract<LineTile, { kind: 'density' }>): Step[] {
  const out: Step[] = []
  const price = (row: number) => grid.p0Ticks + (row + 0.5) * grid.dpTicks
  for (let i = 0; i < cells.ti.length;) {
    const col = cells.ti[i]
    let lo = cells.pi[i], hi = lo, n = 0, sum = 0
    for (; i < cells.ti.length && cells.ti[i] === col; i++) {
      const k = cells.buyN[i] + cells.sellN[i]
      lo = Math.min(lo, cells.pi[i]); hi = Math.max(hi, cells.pi[i]); n += k; sum += k * cells.pi[i]
    }
    out.push([grid.t0Ms + (col + 0.5) * grid.dtMs, price(lo), price(hi), price(n ? sum / n : lo), grid.dtMs])
  }
  return out
}

/** `tiles` from the finest to the coarsest. Equal times keep the order of their tile. */
export function joinTiles(tiles: LineTile[]): PriceLine {
  const taken: Span[] = []
  const all: Step[] = []
  for (const tile of tiles) {
    const steps = tile.kind === 'density' ? columnSteps(tile) : Array.from(tile.prints.ts, (t, i): Step => { const p = tile.prints.ticks[i]; return [t, p, p, p, 0] })
    if (!steps.length) continue
    for (const s of steps) if (!inAny(s[0], taken)) all.push(s)
    const half = tile.kind === 'density' ? tile.grid.dtMs / 2 : 0
    taken.push([steps[0][0] - half, steps[steps.length - 1][0] + half])
  }
  all.sort((a, b) => a[0] - b[0])
  const col = (k: number) => Float64Array.from(all, (s) => s[k])
  return { t: col(0), lo: col(1), hi: col(2), avg: col(3), ms: col(4) }
}

/** The steps of a time window, with one more on each side so the line runs to the edges: [first, end). */
export function windowOf(line: PriceLine, t0: number, t1: number): [number, number] {
  if (!line.t.length) return [0, 0]
  let a = nearestIndex(line.t, t0), b = nearestIndex(line.t, t1)
  while (a > 0 && line.t[a] >= t0) a--
  while (b < line.t.length - 1 && line.t[b] <= t1) b++
  return [a, b + 1]
}

type Band = Array<{ x: number; top: number; bottom: number }>

/** 0 while a column is up to 2 pixels wide (the line shows its whole range), 1 from 4.5 pixels (the line is its average price). */
export const closeIn = (px: number) => Math.min(1, Math.max(0, (px - 2) / 2.5))

/**
 * The line on a screen: for each pixel column its middle and the places of the highest and lowest price of the line and of the measured
 * range. `x` and `y` place a time and a price.
 */
export function lineBand(line: PriceLine, t0: number, t1: number, x: (t: number) => number, y: (ticks: number) => number): { line: Band; range: Band } {
  const [a, b] = windowOf(line, t0, t1)
  const perMs = (x(t1) - x(t0)) / (t1 - t0)
  const out: { line: Band; range: Band } = { line: [], range: [] }
  for (let i = a; i < b;) {
    const first = x(line.t[i]), px = Math.floor(first)
    let last = first, lo = Infinity, hi = -Infinity, low = Infinity, high = -Infinity
    for (; i < b && Math.floor(x(line.t[i])) === px; i++) {
      const k = closeIn(line.ms[i] * perMs), avg = line.avg[i]
      last = x(line.t[i])
      lo = Math.min(lo, line.lo[i] + (avg - line.lo[i]) * k); hi = Math.max(hi, line.hi[i] + (avg - line.hi[i]) * k)
      low = Math.min(low, line.lo[i]); high = Math.max(high, line.hi[i])
    }
    out.line.push({ x: (first + last) / 2, top: y(hi), bottom: y(lo) })
    out.range.push({ x: (first + last) / 2, top: y(high), bottom: y(low) })
  }
  return out
}

/** The outline of the band: along the highest prices and back along the lowest. Where the two are one price it is a plain line. */
export function outline(band: Band): Array<[number, number]> {
  return [...band.map((p): [number, number] => [p.x, p.top]), ...[...band].reverse().map((p): [number, number] => [p.x, p.bottom])]
}
