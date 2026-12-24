/**
 * Canvas 2D drawing of the Trade Inspector. Positions are layout (a served time and price mapped to pixels); every printed figure is a
 * string from the manifest. No WebGL: a 2D canvas draws the 12,000 prints of the longest window in one frame.
 */
import type { Density, Prints } from './decode'
import { Occupancy, carryCallout, placeCallout, type Box, type Placement } from './callout'
import { clockLabel, colourShare, makeScale, niceTimeStep, priceTicks, timeTicks, type Rect, type View } from './geometry'
import { lineBand, outline, type PriceLine } from './priceLine'
import { overlayFor, signedRows, type Horizon, type InspectorManifest, type LevelId } from './inspectorModel'

export type Palette = { page: string; card: string; stage: string; ink: string; inkOn: string; muted: string; faint: string; hairline: string; buy: string; sell: string; focus: string }
export type Fonts = { mono: string; body: string }

export type DensityLayer = { kind: 'density'; alpha: number; cells: Density; grid: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number } }
export type PrintsLayer = { kind: 'prints'; alpha: number; prints: Prints }
export type Layer = DensityLayer | PrintsLayer
export type Cross = { t: number; ticks: number; kind: 'print' | 'cell'; index: number } | null

export const MARGIN = { l: 62, r: 14, t: 12, b: 28 }
export const PANEL_MAX = 0.42

export function plotRect(width: number, height: number, panelFrac: number): Rect {
  const h = (height - MARGIN.t - MARGIN.b) * (1 - panelFrac)
  return { x: MARGIN.l, y: MARGIN.t, w: Math.max(10, width - MARGIN.l - MARGIN.r), h: Math.max(10, h) }
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.length < 7 ? hex.slice(1, 4).replace(/./g, '$&$&') : hex.slice(1, 7), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export const rgba = (hex: string, a: number) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})` }

/** Glyph radius in CSS pixels from the size bucket and the window's span: the fewer the prints on screen, the larger each one is drawn. */
export function glyphRadius(bucket: number, spanMs: number): number {
  const k = Math.min(1, Math.max(0.3, Math.pow(1500 / spanMs, 0.3)))
  return Math.min(spanMs > 60_000 ? 1.7 : 13, (1.2 + bucket * 0.8) * k) // a wide window holds thousands of prints: small, filled dots
}

export type Glyph = { x: number; y: number; r: number; buy: boolean }

/** The prints inside a window, as pixel glyphs. Times and prices map linearly; a print is never moved off its own price. */
export function printGlyphs(p: Prints, view: View, rect: Rect): Glyph[] {
  const sc = makeScale(view, rect)
  const span = view.t1 - view.t0
  const out: Glyph[] = []
  for (let i = 0; i < p.ts.length; i++) {
    const t = p.ts[i]
    if (t < view.t0 || t > view.t1) continue
    const y = sc.y(p.ticks[i])
    if (y < rect.y - 14 || y > rect.y + rect.h + 14) continue
    out.push({ x: sc.x(t), y, r: glyphRadius(p.bucket[i], span), buy: p.buy[i] === 1 })
  }
  return out
}

const usd = (ticks: number, dp = 2) => (ticks / 100).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })

function halo(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, ground: string) {
  ctx.lineWidth = 3.5
  ctx.strokeStyle = ground
  ctx.lineJoin = 'round'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
}

/** The price as one neutral line. In a wide window a pixel holds buyers and sellers together, so their two colours would only blur into a third. */
function strokeLine(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, ink: string, ground: string, alpha: number) {
  if (pts.length < 2) return
  // 82% ink, mixed with the ground beforehand: the filled range and its edge overlap, and two see-through layers would show as an outline
  const [r, g, b] = hexToRgb(ink).map((c, i) => Math.round(c * 0.82 + hexToRgb(ground)[i] * 0.18))
  ctx.lineWidth = 1.5
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
}

/**
 * How strongly the line is drawn along the plot, as stretches that never overlap: full where there are no coloured trades, and `1 - share`
 * where the most coloured group of trades stands.
 */
export function lineRuns(rect: { x: number; w: number }, trades: Array<{ x0: number; x1: number; share: number }>): Array<{ x0: number; x1: number; alpha: number }> {
  const end = rect.x + rect.w
  const top = trades.reduce<{ x0: number; x1: number; share: number } | null>((a, b) => (b.share > (a?.share ?? 0) ? b : a), null)
  if (!top) return [{ x0: rect.x, x1: end, alpha: 1 }]
  return [{ x0: rect.x, x1: top.x0, alpha: 1 }, { x0: top.x0, x1: top.x1, alpha: 1 - top.share }, { x0: top.x1, x1: end, alpha: 1 }]
    .filter((r) => r.x1 > r.x0 && r.alpha > 0.003)
}

/** What was placed, for the page (the card's place is kept between frames) and for tests. */
export type DrawResult = { callout: Placement | null; occ: Occupancy; /** the trades carry the buyer and seller colours in this frame */ coloured: boolean }
export type CalloutState = { card: Box | null; /** set while the camera moves: the card's offset from the fill */ at?: { dx: number; dy: number } | null }

export type DrawArgs = {
  state?: CalloutState
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  palette: Palette
  fonts: Fonts
  view: View
  layers: Layer[]
  /** the price of every tile that is loaded, as one line */
  line: PriceLine
  level: LevelId
  panelFrac: number
  manifest: InspectorManifest
  horizon: Horizon
  cross: Cross
}

export function drawInspector(a: DrawArgs): DrawResult {
  const { ctx, width, height, palette: P, fonts, view, layers, line, level, panelFrac, manifest: M, horizon, cross } = a
  const ov = overlayFor(level)
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = P.card
  ctx.fillRect(0, 0, width, height)
  const rect = plotRect(width, height, panelFrac)
  const sc = makeScale(view, rect)
  const mono = (px: number, w = 500) => { ctx.font = `${w} ${px}px ${fonts.mono}` }
  // everything drawn inside the plot is entered here, so the fill's label card can go to free space
  const occ = new Occupancy(rect)
  const markText = (text: string, x: number, y: number, px = 12) => {
    const w = ctx.measureText(text).width
    const x0 = ctx.textAlign === 'right' ? x - w : ctx.textAlign === 'center' ? x - w / 2 : x
    occ.mark({ x: x0, y: y - px, w, h: px + 4 })
  }
  const markCircle = (x: number, y: number, r: number) => occ.mark({ x: x - r, y: y - r, w: 2 * r, h: 2 * r })

  // grid and axes (prices in dollars, times in UTC)
  const pLoUsd = view.pLo / 100
  const pHiUsd = view.pHi / 100
  const pTicks = priceTicks(pLoUsd, pHiUsd, Math.max(3, Math.round(rect.h / 56)))
  const step = niceTimeStep(view.t1 - view.t0, Math.max(3, Math.round(rect.w / 130)))
  const tTicks = timeTicks(view.t0, view.t1, step)
  ctx.lineWidth = 1
  ctx.strokeStyle = rgba(P.hairline, 1)
  ctx.beginPath()
  for (const p of pTicks) { const y = Math.round(sc.y(p * 100)) + 0.5; ctx.moveTo(rect.x, y); ctx.lineTo(rect.x + rect.w, y) }
  for (const t of tTicks) { const x = Math.round(sc.x(t)) + 0.5; ctx.moveTo(x, rect.y); ctx.lineTo(x, rect.y + rect.h) }
  ctx.stroke()
  mono(12)
  ctx.fillStyle = P.muted
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  const dpPrice = pTicks.length > 1 && pTicks[1] - pTicks[0] < 1 ? 2 : 0
  for (const p of pTicks) ctx.fillText(p.toLocaleString('en-US', { minimumFractionDigits: dpPrice, maximumFractionDigits: dpPrice }), rect.x - 8, sc.y(p * 100))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (const t of tTicks) { const x = sc.x(t); if (x > rect.x + 18 && x < rect.x + rect.w - 18) ctx.fillText(clockLabel(t, step), x, rect.y + rect.h + 8) }

  // the field: density cells or single prints, clipped to the plot
  ctx.save()
  ctx.beginPath()
  ctx.rect(rect.x, rect.y, rect.w, rect.h)
  ctx.clip()
  let coloured = false
  // the one line, under the trades; it gives way only where single coloured trades are drawn instead of it
  const band = lineBand(line, view.t0, view.t1, sc.x, sc.y)
  const pts = outline(band.line)
  // behind it, what the wide columns measured: their lowest to their highest price
  ctx.fillStyle = rgba(P.ink, 0.13)
  ctx.beginPath()
  outline(band.range).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.fill()
  const trades = layers.filter((l): l is PrintsLayer => l.kind === 'prints' && l.prints.ts.length > 0).map(({ alpha, prints }) => {
    const glyphs = printGlyphs(prints, view, rect)
    const across = glyphs.length ? Math.max(1, Math.min(rect.w, glyphs[glyphs.length - 1].x - glyphs[0].x)) : rect.w
    const colour = glyphs.length ? colourShare(glyphs.length / across) : 0
    return { alpha, glyphs, colour, share: alpha * colour, x0: Math.max(rect.x, sc.x(prints.ts[0])), x1: Math.min(rect.x + rect.w, sc.x(prints.ts[prints.ts.length - 1])) }
  })
  for (const run of lineRuns(rect, trades)) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(run.x0, rect.y, run.x1 - run.x0, rect.h)
    ctx.clip()
    strokeLine(ctx, pts, P.ink, P.card, run.alpha)
    ctx.restore()
  }
  // the density cells are not drawn: they are the places the line can go, kept free of the fill's card
  for (const layer of layers) {
    if (layer.kind !== 'density' || layer.alpha <= 0.08) continue
    const { cells, grid } = layer
    const cw = Math.max(1.4, grid.dtMs * sc.kx)
    for (let i = 0; i < cells.ti.length; i++) {
      const t = grid.t0Ms + cells.ti[i] * grid.dtMs
      if (t + grid.dtMs < view.t0 || t > view.t1) continue
      const lo = grid.p0Ticks + cells.pi[i] * grid.dpTicks
      const ch = Math.max(1.4, grid.dpTicks * sc.ky)
      const y = sc.y(lo + grid.dpTicks)
      if (y > rect.y + rect.h || y + ch < rect.y) continue
      occ.mark({ x: sc.x(t), y, w: cw, h: ch })
    }
  }
  for (const { alpha, glyphs, colour, share } of trades) {
    if (alpha > 0.5) coloured = colour >= 0.5
    if (alpha > 0.08) for (const g of glyphs) markCircle(g.x, g.y, g.r)
    if (share <= 0.003) continue
    ctx.globalAlpha = share
    for (const g of glyphs) {
      ctx.beginPath()
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2)
      if (g.buy || g.r < 2.2) { ctx.fillStyle = rgba(g.buy ? P.buy : P.sell, 0.78); ctx.fill() }
      else { ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(P.sell, 0.95); ctx.stroke() } // seller-initiated prints are rings once they are large enough to see
    }
    ctx.globalAlpha = 1
  }

  // overlays: the mid, the two prints that set it, the fill, the caliper
  let calloutPlaced: Placement | null = null
  const f = M.figures
  const fx = sc.x(f.tsMs)
  const fy = sc.y(f.avgPrice * 100)
  const my = sc.y(f.quote.mid * 100)
  ctx.textBaseline = 'alphabetic'
  if (ov.mid) {
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.25
    ctx.strokeStyle = P.ink
    ctx.beginPath(); ctx.moveTo(rect.x, my); ctx.lineTo(Math.max(rect.x, Math.min(rect.x + rect.w, fx)), my); ctx.stroke()
    ctx.setLineDash([])
    occ.mark({ x: rect.x, y: my - 1, w: Math.max(0, Math.min(rect.x + rect.w, fx) - rect.x), h: 2 })
    mono(12, 600)
    ctx.textAlign = 'left'
    if (level !== '5m') { halo(ctx, `mid ${f.text.mid}`, rect.x + 8, my - 7, P.ink, P.card); markText(`mid ${f.text.mid}`, rect.x + 8, my - 7) }
  }
  if (ov.quotePrints) {
    mono(12, 600)
    for (const [q, who, text, side] of [[f.quote.ask, 'buyer', f.text.ask, 'up'], [f.quote.bid, 'seller', f.text.bid, 'down']] as const) {
      const x = sc.x(q.tsMs)
      const y = sc.y(q.price * 100)
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2)
      ctx.lineWidth = 2; ctx.strokeStyle = P.ink; ctx.stroke()
      markCircle(x, y, 10)
      // the buyer's label stands above its ring; the seller's to the left and below, clear of the cost bracket on the right
      ctx.textAlign = side === 'up' ? 'center' : 'right'
      const long = `last ${who} ${text}`
      const label = ctx.measureText(long).width + 24 < x - rect.x ? long : `${who} ${text}`
      const half = ctx.measureText(label).width / 2 + 6
      const lx = side === 'up' ? Math.min(Math.max(x, rect.x + half), rect.x + rect.w - half) : x - 14
      const ly = y + (side === 'up' ? -16 : 20)
      halo(ctx, label, lx, ly, P.ink, P.card)
      markText(label, lx, ly)
    }
  }
  if (ov.caliper === 'effective') {
    const x = fx + 26
    ctx.lineWidth = 2
    ctx.strokeStyle = P.ink
    ctx.beginPath()
    ctx.moveTo(x - 6, my); ctx.lineTo(x, my); ctx.lineTo(x, fy); ctx.lineTo(x - 6, fy)
    ctx.stroke()
    occ.mark({ x: x - 6, y: Math.min(my, fy) - 1, w: 8, h: Math.abs(fy - my) + 2 })
    mono(13, 700)
    ctx.textAlign = 'left'
    const both = `${f.text.effective.bps} bps, ${f.text.effective.usd4}`
    const cap = x + 14 + ctx.measureText(both).width < rect.x + rect.w ? both : `${f.text.effective.bps} bps`
    halo(ctx, cap, x + 8, (my + fy) / 2 + 5, P.ink, P.card)
    markText(cap, x + 8, (my + fy) / 2 + 5, 13)
  }
  // later mids at the four horizons (+5 min level)
  if (level === '5m') {
    mono(12, 600)
    ctx.textAlign = 'center'
    for (const h of ['1', '15', '60', '300'] as const) {
      const fig = f.horizons[h]
      if (!fig) continue
      const x = sc.x(f.tsMs + Number(h) * 1000)
      const y = sc.y(fig.laterMid.mid * 100)
      const on = h === horizon
      ctx.beginPath(); ctx.arc(x, y, on ? 6 : 4.5, 0, Math.PI * 2)
      ctx.fillStyle = on ? P.ink : P.card; ctx.fill()
      ctx.lineWidth = 2; ctx.strokeStyle = P.ink; ctx.stroke()
      markCircle(x, y, on ? 8 : 6.5)
      if (x - fx > 70) { // the two near ones sit on the fill at this scale: dots only
        const lab = h === '60' ? '+1 min' : '+5 min'
        const lx = Math.min(x, rect.x + rect.w - 24)
        halo(ctx, lab, lx, y - 12, P.ink, P.card)
        markText(lab, lx, y - 12)
      }
    }
  }
  // the fill marker, in ink
  if (ov.fill) {
    ctx.beginPath(); ctx.arc(fx, fy, 6.5, 0, Math.PI * 2)
    ctx.fillStyle = P.ink; ctx.fill()
    ctx.lineWidth = 2.5; ctx.strokeStyle = P.card; ctx.stroke()
    markCircle(fx, fy, 10)
    // the label is a card in free space with a short leader to the marker (never on the prints, the mid, the caliper or another label)
    if (fx > rect.x && fx < rect.x + rect.w && fy > rect.y && fy < rect.y + rect.h) {
      const l1 = `${f.sideLabel} ${f.text.qty} BTC`
      const l2 = `at ${f.text.avgPrice}`
      mono(12, 700)
      const w1 = ctx.measureText(l1).width
      mono(12, 500)
      const w2 = ctx.measureText(l2).width
      const size = { w: Math.ceil(Math.max(w1, w2)) + 20, h: 44 }
      const placed = a.state?.at
        ? carryCallout({ region: rect, fill: { x: fx, y: fy }, size, at: a.state.at })
        : placeCallout({ region: rect, fill: { x: fx, y: fy }, size, occ, prev: a.state?.card ?? null })
      if (placed) {
        calloutPlaced = placed
        if (a.state) a.state.card = placed.card
        const c = placed.card
        const ld = placed.leader
        if (Math.hypot(ld.x1 - ld.x0, ld.y1 - ld.y0) >= 2) {
          ctx.lineWidth = 1.25; ctx.strokeStyle = P.ink
          ctx.beginPath(); ctx.moveTo(ld.x0, ld.y0); ctx.lineTo(ld.x1, ld.y1); ctx.stroke()
        }
        ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, 8)
        ctx.fillStyle = P.card; ctx.fill()
        ctx.lineWidth = 1; ctx.strokeStyle = rgba(P.ink, 0.5); ctx.stroke()
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
        mono(12, 700); ctx.fillStyle = P.ink; ctx.fillText(l1, c.x + 10, c.y + 18)
        mono(12, 500); ctx.fillStyle = P.muted; ctx.fillText(l2, c.x + 10, c.y + 35)
      } else if (a.state) a.state.card = null
    }
  }
  // crosshair
  if (cross) {
    const cx = sc.x(cross.t)
    ctx.lineWidth = 1
    ctx.strokeStyle = rgba(P.ink, 0.55)
    ctx.setLineDash([2, 3])
    ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, rect.y); ctx.lineTo(Math.round(cx) + 0.5, rect.y + rect.h); ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath(); ctx.arc(cx, sc.y(cross.ticks), cross.kind === 'print' ? 6 : 4, 0, Math.PI * 2)
    ctx.lineWidth = 2; ctx.strokeStyle = P.focus; ctx.stroke()
  }
  ctx.restore()

  // plot border
  ctx.strokeStyle = P.hairline
  ctx.lineWidth = 1
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h)

  // the signed bracket panel under the chart at +5 min: effective = realized + impact as lengths on one axis, in bps
  if (panelFrac > 0.02) {
    const fig = f.horizons[horizon]
    const py = rect.y + rect.h + MARGIN.b - 6
    const ph = height - py - 8
    ctx.save()
    ctx.globalAlpha = Math.min(1, panelFrac / PANEL_MAX)
    ctx.fillStyle = P.stage
    ctx.fillRect(rect.x, py, rect.w, ph)
    if (fig) {
      const eff = f.effective.bps
      const rows = signedRows(eff, fig.impactBps)
      const lim = Math.max(Math.abs(fig.impactBps), Math.abs(eff), Math.abs(fig.realizedBps)) * 1.12 || 1
      const [left, right] = rect.w < 480 ? [82, 94] : [120, 150]   // the columns of the names and of the figures; a phone keeps room for the bars
      const ax: Rect = { x: rect.x + left, y: py, w: rect.w - left - right, h: ph }
      const X = (bps: number) => ax.x + ((bps + lim) / (2 * lim)) * ax.w
      const rowH = ph / 3.6
      const text = f.text.horizons[horizon]
      const draw = (i: number, label: string, from: number, to: number, value: string, strong: boolean) => {
        const y = py + 10 + i * rowH + rowH / 2
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        mono(12, 600); ctx.fillStyle = P.ink; ctx.fillText(label, rect.x + 10, y)
        const x0 = X(from)
        const x1 = X(to)
        ctx.lineWidth = strong ? 3 : 2.5
        ctx.strokeStyle = strong ? P.ink : P.muted
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y)
        ctx.moveTo(x0, y - 5); ctx.lineTo(x0, y + 5); ctx.moveTo(x1, y - 5); ctx.lineTo(x1, y + 5)
        ctx.stroke()
        ctx.textAlign = 'left'
        ctx.fillStyle = P.ink
        mono(12, 700)
        ctx.fillText(value, ax.x + ax.w + 12, y)
      }
      // zero line
      ctx.strokeStyle = P.faint; ctx.lineWidth = 1; ctx.setLineDash([3, 3])
      ctx.beginPath(); ctx.moveTo(X(0) + 0.5, py + 14); ctx.lineTo(X(0) + 0.5, py + ph - 4); ctx.stroke(); ctx.setLineDash([])
      mono(11, 600); ctx.fillStyle = P.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top'
      ctx.fillText('0 bps', X(0), py + 1)
      draw(0, 'impact', rows.impact.from, rows.impact.to, text ? `${text.impactBps} bps` : '', false)
      draw(1, 'realized', rows.realized.from, rows.realized.to, text ? `${text.realizedBps} bps` : '', false)
      draw(2, 'effective', rows.effective.from, rows.effective.to, `${f.text.effective.bps} bps`, true)
      if (rows.splitOutside) {
        mono(12, 500); ctx.fillStyle = P.muted; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
        const why = 'The split point lies outside the bracket: the two parts have opposite signs.'
        ctx.fillText(ctx.measureText(why).width + 20 < rect.w ? why : 'The two parts have opposite signs.', rect.x + 10, py + ph - 4)
      }
    }
    ctx.restore()
  }
  ctx.restore()
  return { callout: calloutPlaced, occ, coloured }
}

export { usd as priceText }
