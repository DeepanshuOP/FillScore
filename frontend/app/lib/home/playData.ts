import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PlayData } from '../../components/marketing/PlayOut'
import { decodePrints } from '../../ui/v8/inspector/decode'
import type { InspectorManifest } from '../../ui/v8/inspector/inspectorModel'
import { HORIZONS, playPoints } from './playModel'

/** Server only: the prints around the fill (the committed 5 minute tile) as three SVG paths, and the served text of each horizon. */
export function loadPlay(m: InspectorManifest): PlayData {
  const meta = m.tiles.act34
  const b = readFileSync(join(process.cwd(), 'public/trade', meta.file))
  const p = decodePrints(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, meta.t0Ms!, meta.refTicks!)
  let lo = Infinity
  let hi = -Infinity
  for (const t of p.ticks) { if (t < lo) lo = t; if (t > hi) hi = t }
  const pad = (hi - lo) * 0.08
  lo -= pad
  hi += pad
  const y = (price: number) => (hi - price * 100) / (hi - lo)
  const pts = playPoints(p.ts, p.ticks, p.buy, m.figures.tsMs, lo, hi, 300)
  const at = (q: { x: number; y: number }) => `${(q.x * 1000).toFixed(1)} ${(q.y * 400).toFixed(1)}`
  const dots = (buy: boolean) => pts.filter((q) => q.buy === buy).map((q) => `M${at(q)}h0`).join('')
  const f = m.figures
  const t = f.text
  return {
    line: pts.map((q, i) => `${i === 0 ? 'M' : 'L'}${at(q)}`).join(''),
    buys: dots(true), sells: dots(false),
    midY: y(f.quote.mid), fillY: y(f.avgPrice),
    fill: { side: f.sideLabel, qty: t.qty, price: t.avgPrice, time: t.fillTime, mid: t.mid, effective: t.effective.bps, effectiveBps: f.effective.bps },
    horizons: HORIZONS.map((h) => {
      const served = f.horizons[h.id]!
      const text = t.horizons[h.id]
      return { id: h.id, at: text.at, mid: text.laterMid, y: y(served.laterMid.mid),
        bars: { realized: text.realizedBps, impact: text.impactBps, realizedBps: served.realizedBps, impactBps: served.impactBps } }
    }),
  }
}
