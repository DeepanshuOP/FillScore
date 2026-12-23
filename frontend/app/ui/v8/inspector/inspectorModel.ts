/**
 * What the Trade Inspector shows, as pure functions over the served manifest (`design-lab/v7/tiles/manifest.json`, built offline by
 * `ml-service/design_v7`). Every string comes from the manifest. The only arithmetic in this file places values on a screen.
 */

import { clockLabel, nearestIndex, type View } from './geometry'

export const INSIGHT_LEVELS = ['24h', '1h', '1m', '10s', '1s', '5m'] as const
export type LevelId = (typeof INSIGHT_LEVELS)[number]
export type Horizon = '1' | '15' | '60' | '300'

export type LaterQuote = { mid: number; quality: string; ask: { price: number; tsMs: number } | null; bid: { price: number; tsMs: number } | null }
export type InspectorManifest = {
  provenance: string
  account: string
  orderId: string
  source: { url: string; file: string; sha256: string; checksumUrl: string; date: string; prints: number }
  levels: Array<{ id: string; label: string; tile: string; kind: string; view: { t0Ms: number; t1Ms: number; pLoTicks: number; pHiTicks: number; prints: number; windowText: string } | null }>
  tiles: Record<string, { file: string; kind: string; bytes: number; t0Ms?: number; refTicks?: number; count?: number; grid?: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number; nT: number; nP: number } }>
  figures: {
    sideLabel: string
    tsMs: number
    avgPrice: number
    qty: number
    quote: { mid: number; ask: { price: number; tsMs: number }; bid: { price: number; tsMs: number } }
    effective: { bps: number; usd: number }
    horizons: Record<string, { realizedBps: number; impactBps: number; laterMid: LaterQuote } | null>
    text: {
      mid: string; avgPrice: string; qty: string; fillTime: string; ask: string; bid: string; askTime: string; bidTime: string
      fee: { usd: string; usd4: string; bps: string }
      effective: { bps: string; usd: string; usd4: string }
      horizons: Record<string, { at: string; laterMid: string; realizedBps: string; impactBps: string; realizedUsd4: string; impactUsd4: string }>
    }
  }
}

export type Readout = { main: string; sub: string }
const NONE: Readout = { main: 'insufficient data', sub: '' }

export function readoutsFor(m: InspectorManifest, horizon: string) {
  const t = m.figures.text
  const h = t.horizons[horizon]
  return {
    fee: { main: `${t.fee.bps} bps`, sub: t.fee.usd } as Readout,
    effective: { main: `${t.effective.bps} bps`, sub: t.effective.usd4 } as Readout,
    realized: h ? { main: `${h.realizedBps} bps`, sub: h.realizedUsd4 } : NONE,
    impact: h ? { main: `${h.impactBps} bps`, sub: h.impactUsd4 } : NONE,
  }
}

/**
 * What the two later-mid figures mean, in plain words. They are signed by the side of the fill: impact is minus when the mid then
 * moved against the direction of the fill, so for a sale a minus means the price rose and for a purchase that it fell.
 */
export function splitWords(sideLabel: string, name: string): { impact: string; realized: string } {
  const sale = sideLabel === 'SELL'
  return {
    impact: `How far the mid had moved ${name} later. Minus means it ${sale ? 'rose' : 'fell'}.`,
    realized: `The same ${sale ? 'sale' : 'purchase'} measured against that later mid.`,
  }
}

export type Overlay = { field: 'density' | 'prints'; fill: boolean; mid: boolean; quotePrints: boolean; caliper: 'effective' | 'signed' | null }

/** Density at the two wide levels, single prints from one minute down; the fill marker everywhere; the caliper at 1 s and +5 min only. */
export function overlayFor(level: LevelId): Overlay {
  const wide = level === '24h' || level === '1h'
  return { field: wide ? 'density' : 'prints', fill: true, mid: !wide, quotePrints: level === '1s', caliper: level === '1s' ? 'effective' : level === '5m' ? 'signed' : null }
}

const dollars = (ticks: number) => (ticks / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** The crosshair line for one print: its served time, side and price. */
export function printReadout(tsMs: number, ticks: number, buy: boolean): string {
  return `${clockLabel(tsMs, 1)} UTC: ${buy ? 'buyer-initiated' : 'seller-initiated'} print at ${(ticks / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** The crosshair line for one density cell: its time and price range and the two served counts. */
export function cellReadout(grid: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number }, ti: number, pi: number, buyN: number, sellN: number): string {
  const a = grid.t0Ms + ti * grid.dtMs
  const lo = grid.p0Ticks + pi * grid.dpTicks
  return `${clockLabel(a, grid.dtMs)} to ${clockLabel(a + grid.dtMs, grid.dtMs)} UTC, $${dollars(lo)} to $${dollars(lo + grid.dpTicks)}: ${buyN} buyer-initiated and ${sellN} seller-initiated prints`
}

const PAD = 0.07
/** The camera of a level: its window in time and price, with 7% of the price range added above and below, and the tile it reads. */
export function viewOf(m: InspectorManifest, id: LevelId): { view: View; tile: string } {
  const lv = m.levels.find((l) => l.id === id)!
  const v = lv.view!
  const pad = (v.pHiTicks - v.pLoTicks) * PAD
  return { view: { t0: v.t0Ms, t1: v.t1Ms, pLo: v.pLoTicks - pad, pHi: v.pHiTicks + pad }, tile: lv.tile }
}

/** Plain-text facts for one level, for assistive technology and for a reader without the canvas. Served strings only. */
export function levelFacts(m: InspectorManifest, level: LevelId): string[] {
  const t = m.figures.text
  const lv = m.levels.find((l) => l.id === level)
  const out = [`${m.provenance}.`]
  if (lv?.view) out.push(`Window ${lv.view.windowText}, ${lv.view.prints.toLocaleString('en-US')} public prints.`)
  out.push(`The fill: ${m.figures.sideLabel} ${t.qty} BTC at ${t.avgPrice}, ${t.fillTime} UTC.`)
  if (level === '1s' || level === '5m') {
    out.push(`The mid before the fill: ${t.mid}, set by the last buyer-initiated print ${t.ask} at ${t.askTime} UTC and the last seller-initiated print ${t.bid} at ${t.bidTime} UTC.`)
    out.push(`Effective cost ${t.effective.bps} bps, ${t.effective.usd4}.`)
  }
  if (level === '5m') {
    for (const h of ['1', '15', '60', '300']) {
      const x = t.horizons[h]
      if (x) out.push(`At ${h === '60' ? '1 minute' : h === '300' ? '5 minutes' : `${h} seconds`} (${x.at} UTC): later mid ${x.laterMid}, realized ${x.realizedBps} bps, price impact ${x.impactBps} bps.`)
    }
  }
  return out
}

export type Span = { from: number; to: number }

/**
 * The three rows of the signed bracket, in bps, from served values only: impact 0 -> impact, realized impact -> effective (the served
 * effective cost is where the realized part ends, because effective = realized + impact), effective 0 -> effective.
 */
export function signedRows(effective: number, impact: number) {
  const lo = Math.min(0, effective)
  const hi = Math.max(0, effective)
  return {
    impact: { from: 0, to: impact } as Span,
    realized: { from: impact, to: effective } as Span,
    effective: { from: 0, to: effective } as Span,
    splitOutside: impact < lo || impact > hi,
  }
}

/** Where the print nearest in time to `t` sits on the same small drawing (the same scaling as `sparkPoints`). */
export function sparkMarker(ts: ArrayLike<number>, price: ArrayLike<number>, w: number, h: number, t: number): [number, number] | null {
  const n = ts.length
  if (n === 0) return null
  let pMin = Infinity
  let pMax = -Infinity
  for (let i = 0; i < n; i++) { if (price[i] < pMin) pMin = price[i]; if (price[i] > pMax) pMax = price[i] }
  const t0 = ts[0]
  const span = ts[n - 1] - t0 || 1
  const range = pMax - pMin || 1
  const i = nearestIndex(ts, t)
  return [((ts[i] - t0) / span) * w, h - ((price[i] - pMin) / range) * h]
}

/** Points for a small line of price against time. Over `limit` points, each bin keeps its lowest and highest point, in time order. */
export function sparkPoints(ts: ArrayLike<number>, price: ArrayLike<number>, w: number, h: number, limit: number): Array<[number, number]> {
  const n = ts.length
  if (n === 0) return []
  let pMin = Infinity
  let pMax = -Infinity
  for (let i = 0; i < n; i++) { if (price[i] < pMin) pMin = price[i]; if (price[i] > pMax) pMax = price[i] }
  const t0 = ts[0]
  const span = ts[n - 1] - t0 || 1
  const range = pMax - pMin || 1
  const pt = (i: number): [number, number] => [((ts[i] - t0) / span) * w, h - ((price[i] - pMin) / range) * h]
  if (n <= limit) return Array.from({ length: n }, (_, i) => pt(i))
  const bins = Math.max(1, Math.floor(limit / 2))
  const size = Math.ceil(n / bins)
  const out: Array<[number, number]> = []
  for (let b = 0; b < bins; b++) {
    const a = b * size
    const z = Math.min(n, a + size)
    if (a >= z) break
    let lo = a
    let hi = a
    for (let i = a; i < z; i++) { if (price[i] < price[lo]) lo = i; if (price[i] > price[hi]) hi = i }
    const idx = lo === hi ? [lo] : lo < hi ? [lo, hi] : [hi, lo]
    for (const i of idx) out.push(pt(i))
  }
  return out
}
