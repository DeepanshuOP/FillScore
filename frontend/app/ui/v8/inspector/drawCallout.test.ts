import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeDensity, decodePrints } from './decode'
import { PANEL_MAX, drawInspector, hexToRgb,plotRect, printGlyphs, type Layer, type Palette } from './draw'
import { makeScale } from './geometry'
import { INSIGHT_LEVELS, viewOf, type InspectorManifest, type LevelId } from './inspectorModel'
import { LINE_TILES, joinTiles } from './priceLine'

/**
 * Item 3 of v8.1: the label of the fill is a card in free space with a leader to the marker, at every zoom level. This draws the
 * six levels of the real committed tiles on a recording canvas (two stage sizes: the 1440 window and the 390 phone) and checks, from the
 * tiles themselves and not from the occupancy grid the placement used, that the card covers no print, no density cell and not the marker.
 */
const TILES = join(__dirname, '../../../design-lab/v7/tiles')
const manifest = JSON.parse(readFileSync(join(TILES, 'manifest.json'), 'utf8')) as InspectorManifest
const P: Palette = { page: '#FFFFFF', card: '#FFFFFF', stage: '#F3F4F6', ink: '#242424', inkOn: '#FFFFFF', muted: '#5F6570', faint: '#767B86', hairline: '#E5E7EB', buy: '#1F5FD6', sell: '#B8530A', focus: '#2563EB' }

function recordingCtx(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = { font: '12px mono', textAlign: 'left' }
  const noop = () => undefined
  return new Proxy(target, {
    get(t, k: string) {
      if (k === 'measureText') return (s: string) => ({ width: s.length * parseFloat(String(t.font).match(/([\d.]+)px/)?.[1] ?? '12') * 0.6 }) // a mono face is 0.6 em wide per character
      return k in t ? t[k] : noop
    },
    set(t, k: string, v) { t[k] = v; return true },
  }) as unknown as CanvasRenderingContext2D
}

function layerOf(name: string): Layer {
  const meta = manifest.tiles[name]
  const b = readFileSync(join(TILES, meta.file))
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  if (meta.kind === 'density') {
    const cells = decodeDensity(buf)
    return { kind: 'density', alpha: 1, cells, grid: meta.grid! }
  }
  return { kind: 'prints', alpha: 1, prints: decodePrints(buf, meta.t0Ms!, meta.refTicks!) }
}

const line = joinTiles(LINE_TILES.map(layerOf))
/** The ink #242424 (36) at 82% on the white card: 36 x 0.82 + 255 x 0.18 = 29.52 + 45.9 = 75.42. */
const LINE = 'rgba(75,75,75,1.000)'

/** The order of 2026-12-24: half way between two tiles there is still one line, not a coarse one over a detailed one. */
describe('one price line at every step of a zoom', () => {
  for (const [from, to, level] of [['day24h', 'hour2h', '24h'], ['hour2h', 'prints1min', '1h']] as const) {
    it(`${from} and ${to} on screen together: the line is stroked once`, () => {
      let strokes = 0
      const inner = recordingCtx()
      const ctx = new Proxy(inner, { get: (t, k) => Reflect.get(t, k), set: (t, k, v) => { if (k === 'strokeStyle' && v === LINE) strokes++; return Reflect.set(t, k, v) } })
      const { view } = viewOf(manifest, level)
      drawInspector({ ctx, width: 1120, height: 477, palette: P, fonts: { mono: 'mono', body: 'sans' }, view, line, layers: [layerOf(from), { ...layerOf(to), alpha: 0.9 }], level, panelFrac: 0, manifest, horizon: '300', cross: null })
      expect(strokes).toBe(1)
    })
  }
})

/** Deepanshu's rule of 2026-12-23: one neutral line where buyers and sellers cannot be told apart, the two colours where they can. */
describe('the colours of the field', () => {
  const [r, g] = [hexToRgb(P.buy), hexToRgb(P.sell)].map((c) => `rgba(${c.join(',')},`)
  for (const [level, coloured] of [['24h', false], ['1h', false], ['1m', true], ['10s', true], ['1s', true], ['5m', false]] as const) {
    it(`${level}: ${coloured ? 'buyer and seller colours' : 'no buyer or seller colour, one line in ink'}`, () => {
      const used = new Set<string>()
      const inner = recordingCtx()
      const ctx = new Proxy(inner, { get: (t, k) => Reflect.get(t, k), set: (t, k, v) => { if (k === 'fillStyle' || k === 'strokeStyle') used.add(String(v)); return Reflect.set(t, k, v) } })
      const { view, tile } = viewOf(manifest, level)
      drawInspector({ ctx, width: 1120, height: 477, palette: P, fonts: { mono: 'mono', body: 'sans' }, view, line, layers: [layerOf(tile)], level, panelFrac: 0, manifest, horizon: '300', cross: null })
      const has = (prefix: string) => [...used].some((c) => c.startsWith(prefix))
      expect([has(r), has(g)]).toEqual([coloured, coloured])
      if (!coloured) expect(used.has(LINE)).toBe(true)
    })
  }
})

const intersects =(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

for (const [size, w, h] of [['1440 window', 1120, 477], ['390 phone', 362, 399]] as const) {
  describe(`fill callout, ${size} (${w} x ${h} canvas)`, () => {
    for (const level of INSIGHT_LEVELS) {
      it(`${level}: the card sits in free space, off the marker, with a leader to it`, () => {
        const { view, tile } = viewOf(manifest, level as LevelId)
        const layer = layerOf(tile)
        const panel = level === '5m' ? PANEL_MAX : 0
        const r = drawInspector({ ctx: recordingCtx(), width: w, height: h, palette: P, fonts: { mono: 'mono', body: 'sans' }, view, line, layers: [layer], level: level as LevelId, panelFrac: panel, manifest, horizon: '300', cross: null })
        const rect = plotRect(w, h, panel)
        const sc = makeScale(view, rect)
        const fx = sc.x(manifest.figures.tsMs)
        const fy = sc.y(manifest.figures.avgPrice * 100)
        const fillInPlot = fx > rect.x && fx < rect.x + rect.w && fy > rect.y && fy < rect.y + rect.h
        if (!fillInPlot) { expect(r.callout).toBeNull(); return }
        expect(r.callout).not.toBeNull()
        const c = r.callout!.card
        // inside the plot
        expect(c.x).toBeGreaterThanOrEqual(rect.x)
        expect(c.y).toBeGreaterThanOrEqual(rect.y)
        expect(c.x + c.w).toBeLessThanOrEqual(rect.x + rect.w)
        expect(c.y + c.h).toBeLessThanOrEqual(rect.y + rect.h)
        // not on the marker (radius 6.5 plus its ring)
        expect(intersects(c, { x: fx - 9, y: fy - 9, w: 18, h: 18 })).toBe(false)
        // not on any print or density cell of the tile, computed here from the tile and the camera
        if (layer.kind === 'prints') {
          const hit = printGlyphs(layer.prints, view, rect).filter((g) => intersects(c, { x: g.x - g.r, y: g.y - g.r, w: 2 * g.r, h: 2 * g.r }))
          expect(hit.length).toBe(0)
        } else {
          const { cells, grid } = layer
          const cw = Math.max(1.4, grid.dtMs * sc.kx)
          let hits = 0
          for (let i = 0; i < cells.ti.length; i++) {
            const t = grid.t0Ms + cells.ti[i] * grid.dtMs
            const ch = Math.max(1.4, grid.dpTicks * sc.ky)
            const y = sc.y(grid.p0Ticks + cells.pi[i] * grid.dpTicks + grid.dpTicks)
            if (intersects(c, { x: sc.x(t), y, w: cw, h: ch })) hits++
          }
          expect(hits).toBe(0)
        }
        // the leader joins the card to the marker without reaching into it
        const L = r.callout!.leader
        expect(Math.hypot(L.x1 - fx, L.y1 - fy)).toBeLessThanOrEqual(9.001)
        expect(r.callout!.overlapCells).toBe(0)
      })
    }
  })
}
