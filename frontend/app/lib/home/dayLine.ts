import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeDensity } from '../../ui/v8/inspector/decode'
import { highLow, priceTicks, timeTicks } from '../../ui/v8/inspector/geometry'
import { viewOf, type InspectorManifest } from '../../ui/v8/inspector/inspectorModel'

export type DayLine = {
  /** The price of the day as one SVG path in a box of 2000 x 1000. */
  path: string
  /** Places as shares of the plot, from its top left. `minor` marks are the ones the chart leaves out in a small plot. */
  prices: Array<{ text: string; y: number; minor: boolean }>
  times: Array<{ text: string; x: number; minor: boolean }>
  fill: { x: number; y: number }
}

const HOUR = 3_600_000
const BUCKETS = 288   // five minutes each

/** Server only: the first frame of the Trade Inspector (24 h) from the committed day tile, so the chart is in the page before any script. */
export function loadDayLine(m: InspectorManifest): DayLine {
  const { view, tile } = viewOf(m, '24h')
  const meta = m.tiles[tile]
  const g = meta.grid!
  const b = readFileSync(join(process.cwd(), 'public/trade', meta.file))
  const c = decodeDensity(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  const x = (t: number) => (t - view.t0) / (view.t1 - view.t0)
  const y = (ticks: number) => (view.pHi - ticks) / (view.pHi - view.pLo)
  const pts = highLow(c.ti.length, (i) => Math.floor(x(g.t0Ms + c.ti[i] * g.dtMs) * BUCKETS),
    (i) => x(g.t0Ms + (c.ti[i] + 0.5) * g.dtMs), (i) => y(g.p0Ticks + (c.pi[i] + 0.5) * g.dpTicks))
  return {
    path: pts.map(([px, py], i) => `${i ? 'L' : 'M'}${Math.round(px * 2000)} ${Math.round(py * 1000)}`).join(''),
    prices: priceTicks(view.pLo / 100, view.pHi / 100, 8).map((p) => ({ text: p.toLocaleString('en-US'), y: y(p * 100), minor: p % 2000 !== 0 })),
    times: timeTicks(view.t0 + 1, view.t1 - 1, 3 * HOUR).map((t) => ({ text: new Date(t).toISOString().slice(11, 16), x: x(t), minor: t % (6 * HOUR) !== 0 })),
    fill: { x: x(m.figures.tsMs), y: y(m.figures.avgPrice * 100) },
  }
}
