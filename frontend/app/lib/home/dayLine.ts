import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodeDensity, decodePrints } from '../../ui/v8/inspector/decode'
import { priceTicks, timeTicks } from '../../ui/v8/inspector/geometry'
import { viewOf, type InspectorManifest } from '../../ui/v8/inspector/inspectorModel'
import { LINE_TILES, joinTiles, lineBand, outline, type LineTile } from '../../ui/v8/inspector/priceLine'

export type DayLine = {
  /** The price of the day as one SVG path in a box of 2000 x 1000. */
  path: string
  /** Places as shares of the plot, from its top left. `minor` marks are the ones the chart leaves out in a small plot. */
  prices: Array<{ text: string; y: number; minor: boolean }>
  times: Array<{ text: string; x: number; minor: boolean }>
  fill: { x: number; y: number }
}

const HOUR = 3_600_000
const WIDTH = 1152   // two steps for each of the day tile's 576 columns, about the plot's width in pixels on a desktop

/** Server only: the first frame of the Trade Inspector (24 h) from the committed tiles, the same line as the canvas draws, so the chart is in the page before any script. */
export function loadDayLine(m: InspectorManifest): DayLine {
  const { view } = viewOf(m, '24h')
  const line = joinTiles(LINE_TILES.map((name): LineTile => {
    const meta = m.tiles[name]
    const b = readFileSync(join(process.cwd(), 'public/trade', meta.file))
    const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
    return meta.kind === 'density' ? { kind: 'density', cells: decodeDensity(buf), grid: meta.grid! } : { kind: 'prints', prints: decodePrints(buf, meta.t0Ms!, meta.refTicks!) }
  }))
  const x = (t: number) => (t - view.t0) / (view.t1 - view.t0)
  const y = (ticks: number) => (view.pHi - ticks) / (view.pHi - view.pLo)
  const pts = outline(lineBand(line, view.t0, view.t1, (t) => x(t) * WIDTH, y).line)
  return {
    path: `${pts.map(([px, py], i) => `${i ? 'L' : 'M'}${Math.round((px / WIDTH) * 2000)} ${Math.round(py * 1000)}`).join('')}Z`,
    prices: priceTicks(view.pLo / 100, view.pHi / 100, 8).map((p) => ({ text: p.toLocaleString('en-US'), y: y(p * 100), minor: p % 2000 !== 0 })),
    times: timeTicks(view.t0 + 1, view.t1 - 1, 3 * HOUR).map((t) => ({ text: new Date(t).toISOString().slice(11, 16), x: x(t), minor: t % (6 * HOUR) !== 0 })),
    fill: { x: x(m.figures.tsMs), y: y(m.figures.avgPrice * 100) },
  }
}
