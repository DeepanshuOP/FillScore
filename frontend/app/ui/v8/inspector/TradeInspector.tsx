'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { SegmentedTabs, type TabItem } from '../SegmentedTabs'
import { useReducedMotion } from '../useReducedMotion'
import { decodeDensity, decodePrints, type Density, type Prints } from './decode'
import { PANEL_MAX, drawInspector, plotRect, type Cross, type Layer, type Palette } from './draw'
import { easeInOut, lerpView, makeScale, nearestIndex, type View } from './geometry'
import { INSIGHT_LEVELS, cellReadout, levelFacts, printReadout, readoutsFor, type Horizon, type InspectorManifest, type LevelId } from './inspectorModel'
import { TileError, loadTile } from './loadTile'

const LEVEL_ITEMS: TabItem[] = [
  { id: '24h', label: '24h', ariaLabel: '24 hours' }, { id: '1h', label: '1h', ariaLabel: '1 hour' }, { id: '1m', label: '1m', ariaLabel: '1 minute' },
  { id: '10s', label: '10s', ariaLabel: '10 seconds' }, { id: '1s', label: '1s', ariaLabel: '1 second' }, { id: '5m', label: '+5m', ariaLabel: 'plus 5 minutes' },
]
const HORIZONS: TabItem[] = [{ id: '1', label: '1 s' }, { id: '15', label: '15 s' }, { id: '60', label: '1 min' }, { id: '300', label: '5 min' }]
const HORIZON_NAME: Record<string, string> = { '1': '1 s', '15': '15 s', '60': '1 min', '300': '5 min' }

type Loaded =
  | { kind: 'density'; cells: Density; grid: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number }; maxN: number; index: Map<number, number> }
  | { kind: 'prints'; prints: Prints }

type Anim = { view: View; from: string; to: string; u: number; panel: number; raf: number }

const PAD = 0.07
function viewOf(m: InspectorManifest, id: LevelId): { view: View; tile: string } {
  const lv = m.levels.find((l) => l.id === id)!
  const v = lv.view!
  const pad = (v.pHiTicks - v.pLoTicks) * PAD
  return { view: { t0: v.t0Ms, t1: v.t1Ms, pLo: v.pLoTicks - pad, pHi: v.pHiTicks + pad }, tile: lv.tile }
}

function readPalette(el: HTMLElement): Palette {
  const cs = getComputedStyle(el)
  const v = (n: string) => cs.getPropertyValue(`--v8-${n}`).trim()
  return { page: v('page'), card: v('card'), stage: v('stage'), ink: v('ink'), inkOn: v('ink-on'), muted: v('muted'), faint: v('faint'), hairline: v('hairline'), buy: v('buy'), sell: v('sell'), focus: v('focus') }
}

/**
 * The Trade Inspector: one real fill, zoomed from a day to a second and then forward five minutes, drawn on a 2D canvas from the
 * v7 tiles. Tabs animate the camera (no scroll hijacking). A still image (`poster`) is in the page first and is the LCP element; the
 * canvas takes over when the first tile has loaded. If a tile does not load within the time limit, the still stays and the page says so.
 */
export function TradeInspector({ manifest, tilesBase, poster, still = false }: { manifest: InspectorManifest; tilesBase: string; poster?: ReactNode; still?: boolean }) {
  const uid = useId()
  const reduced = useReducedMotion()
  const [level, setLevel] = useState<LevelId>('24h')
  const [horizon, setHorizon] = useState<Horizon>('300')
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [readout, setReadout] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tiles = useRef<Record<string, Loaded>>({})
  const anim = useRef<Anim | null>(null)
  const cross = useRef<Cross>(null)
  const palette = useRef<Palette | null>(null)
  const fonts = useRef({ mono: 'ui-monospace, monospace', body: 'system-ui, sans-serif' })
  const levelRef = useRef<LevelId>('24h')
  const horizonRef = useRef<Horizon>('300')
  const reducedRef = useRef(reduced)
  useEffect(() => { reducedRef.current = reduced }, [reduced])

  const readouts = useMemo(() => readoutsFor(manifest, horizon), [manifest, horizon])
  const facts = useMemo(() => levelFacts(manifest, level), [manifest, level])

  const layersNow = useCallback((): Layer[] => {
    const a = anim.current
    if (!a) return []
    const mk = (name: string, alpha: number): Layer | null => {
      const t = tiles.current[name]
      if (!t) return null
      return t.kind === 'density' ? { kind: 'density', alpha, cells: t.cells, grid: t.grid, maxN: t.maxN } : { kind: 'prints', alpha, prints: t.prints }
    }
    if (a.from === a.to) return [mk(a.to, 1)].filter((x): x is Layer => x !== null)
    const to = mk(a.to, a.u)
    const from = mk(a.from, to ? 1 - a.u : 1)
    return [from, to].filter((x): x is Layer => x !== null)
  }, [])

  const draw = useCallback(() => {
    const cv = canvas.current
    const a = anim.current
    if (!cv || !a || !palette.current) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const w = cv.clientWidth
    const h = cv.clientHeight
    if (w === 0 || h === 0) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawInspector({ ctx, width: w, height: h, palette: palette.current, fonts: fonts.current, view: a.view, layers: layersNow(), level: levelRef.current, panelFrac: a.panel, manifest, horizon: horizonRef.current, cross: cross.current })
  }, [layersNow, manifest])

  const loadOne = useCallback(async (name: string): Promise<boolean> => {
    if (tiles.current[name]) return true
    const meta = manifest.tiles[name]
    try {
      const buf = await loadTile(`${tilesBase}/${meta.file}`, { timeoutMs: 10_000 })
      if (meta.kind === 'density') {
        const cells = decodeDensity(buf)
        let maxN = 1
        const index = new Map<number, number>()
        for (let i = 0; i < cells.ti.length; i++) { maxN = Math.max(maxN, cells.buyN[i] + cells.sellN[i]); index.set(cells.ti[i] * meta.grid!.nP + cells.pi[i], i) }
        tiles.current[name] = { kind: 'density', cells, grid: meta.grid!, maxN, index }
      } else {
        tiles.current[name] = { kind: 'prints', prints: decodePrints(buf, meta.t0Ms!, meta.refTicks!) }
      }
      return true
    } catch (e) {
      const why = e instanceof TileError ? (e.kind === 'timeout' ? 'did not answer within 10 seconds' : e.kind === 'http' ? `answered ${e.status}` : 'could not be reached') : 'could not be read'
      setProblem(`The data for ${name} ${why}. The still image of the 24 h view stays on screen.`)
      return false
    }
  }, [manifest, tilesBase])

  // start: the 24 h tile first, then the others one by one so the tabs answer at once
  useEffect(() => {
    let dead = false
    const cv = canvas.current
    if (!cv || !box.current) return
    palette.current = readPalette(box.current)
    const cs = getComputedStyle(box.current)
    fonts.current = { mono: cs.getPropertyValue('--v8-font-mono').trim() || fonts.current.mono, body: cs.getPropertyValue('--v8-font-body').trim() || fonts.current.body }
    const first = viewOf(manifest, '24h')
    anim.current = { view: first.view, from: first.tile, to: first.tile, u: 1, panel: 0, raf: 0 }
    ;(async () => {
      if (!(await loadOne(first.tile)) || dead) return
      if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready.catch(() => {})
      if (dead) return
      draw()
      setReady(true)
      ;(window as unknown as { __inspectorReady?: boolean }).__inspectorReady = true
      for (const id of INSIGHT_LEVELS) { if (dead) return; const lv = viewOf(manifest, id); if (await loadOne(lv.tile)) draw() }
    })()
    return () => { dead = true; if (anim.current) cancelAnimationFrame(anim.current.raf) }
  }, [manifest, loadOne, draw])

  // size and theme
  useEffect(() => {
    const cv = canvas.current
    if (!cv) return
    const ro = new ResizeObserver(() => draw())
    ro.observe(cv)
    const mo = new MutationObserver(() => { if (box.current) { palette.current = readPalette(box.current); draw() } })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [draw])

  // zoom: a click on a tab moves the camera (700 ms, eased); reduced motion jumps
  const goTo = useCallback((id: LevelId) => {
    const a = anim.current
    if (!a) { setLevel(id); levelRef.current = id; return }
    setLevel(id)
    levelRef.current = id
    cross.current = null
    setReadout('')
    if (id === '1s') { horizonRef.current = '1'; setHorizon('1') }
    if (id === '5m') { horizonRef.current = '300'; setHorizon('300') }
    const target = viewOf(manifest, id)
    const targetPanel = id === '5m' ? PANEL_MAX : 0
    void loadOne(target.tile).then(() => draw())
    cancelAnimationFrame(a.raf)
    if (reducedRef.current) { a.view = target.view; a.from = target.tile; a.to = target.tile; a.u = 1; a.panel = targetPanel; draw(); return }
    const startView = a.view
    const startPanel = a.panel
    a.from = a.u >= 0.5 ? a.to : a.from
    a.to = target.tile
    const t0 = performance.now()
    const dur = 700
    const tick = (now: number) => {
      const raw = Math.min(1, (now - t0) / dur)
      const e = easeInOut(raw)
      a.view = lerpView(startView, target.view, e)
      a.u = a.from === a.to ? 1 : e
      a.panel = startPanel + (targetPanel - startPanel) * e
      draw()
      if (raw < 1) a.raf = requestAnimationFrame(tick)
      else { a.from = a.to; a.u = 1 }
    }
    a.raf = requestAnimationFrame(tick)
  }, [draw, loadOne, manifest])

  useEffect(() => { horizonRef.current = horizon; draw() }, [horizon, draw])
  useEffect(() => { levelRef.current = level }, [level])

  // crosshair: binary search over print times; a cell lookup on the density levels
  const select = useCallback((e: { clientX: number; clientY: number }) => {
    const cv = canvas.current
    const a = anim.current
    if (!cv || !a || a.u < 1) return
    const r = cv.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const rect = plotRect(r.width, r.height, a.panel)
    if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) { cross.current = null; setReadout(''); draw(); return }
    const sc = makeScale(a.view, rect)
    const tile = tiles.current[a.to]
    if (!tile) return
    if (tile.kind === 'prints') {
      const i = nearestIndex(tile.prints.ts, sc.tAt(x))
      if (i < 0 || Math.abs(sc.x(tile.prints.ts[i]) - x) > 28) { cross.current = null; setReadout(''); draw(); return }
      cross.current = { t: tile.prints.ts[i], ticks: tile.prints.ticks[i], kind: 'print', index: i }
      setReadout(printReadout(tile.prints.ts[i], tile.prints.ticks[i], tile.prints.buy[i] === 1))
    } else {
      const col = Math.floor((sc.tAt(x) - tile.grid.t0Ms) / tile.grid.dtMs)
      const ticks = a.view.pLo + ((rect.y + rect.h - y) / rect.h) * (a.view.pHi - a.view.pLo)
      const row = Math.floor((ticks - tile.grid.p0Ticks) / tile.grid.dpTicks)
      const meta = manifest.tiles[a.to].grid!
      const i = tile.index.get(col * meta.nP + row)
      if (i === undefined) { cross.current = null; setReadout(''); draw(); return }
      cross.current = { t: tile.grid.t0Ms + (col + 0.5) * tile.grid.dtMs, ticks: tile.grid.p0Ticks + (row + 0.5) * tile.grid.dpTicks, kind: 'cell', index: i }
      setReadout(cellReadout(tile.grid, col, row, tile.cells.buyN[i], tile.cells.sellN[i]))
    }
    draw()
  }, [draw, manifest])

  const onKey = (e: KeyboardEvent) => {
    const a = anim.current
    const tile = a && tiles.current[a.to]
    if (!a || !tile || a.u < 1) return
    const n = tile.kind === 'prints' ? tile.prints.ts.length : tile.cells.ti.length
    if (!n) return
    const step = e.shiftKey ? 10 : 1
    let i = cross.current?.index ?? -1
    if (e.key === 'ArrowRight') i = i < 0 ? 0 : Math.min(n - 1, i + step)
    else if (e.key === 'ArrowLeft') i = i < 0 ? n - 1 : Math.max(0, i - step)
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = n - 1
    else if (e.key === 'Escape') { cross.current = null; setReadout(''); draw(); return }
    else return
    e.preventDefault()
    if (tile.kind === 'prints') {
      cross.current = { t: tile.prints.ts[i], ticks: tile.prints.ticks[i], kind: 'print', index: i }
      setReadout(printReadout(tile.prints.ts[i], tile.prints.ticks[i], tile.prints.buy[i] === 1))
    } else {
      const g = tile.grid
      cross.current = { t: g.t0Ms + (tile.cells.ti[i] + 0.5) * g.dtMs, ticks: g.p0Ticks + (tile.cells.pi[i] + 0.5) * g.dpTicks, kind: 'cell', index: i }
      setReadout(cellReadout(g, tile.cells.ti[i], tile.cells.pi[i], tile.cells.buyN[i], tile.cells.sellN[i]))
    }
    draw()
  }

  return (
    <div className="v8-insp" data-testid="trade-inspector" data-level={level} ref={box}>
      <div className="v8-insp-bar">
        <SegmentedTabs label="Zoom level" items={LEVEL_ITEMS} value={level} onChange={(id) => goTo(id as LevelId)} controls={`${uid}-stage`} />
        <dl className="v8-insp-readouts" aria-label="Figures of this fill">
          <div><dt>Fee</dt><dd><span className="v8-figure">{readouts.fee.main}</span><small className="v8-figure">{readouts.fee.sub}</small></dd></div>
          <div><dt>Effective cost</dt><dd><span className="v8-figure">{readouts.effective.main}</span><small className="v8-figure">{readouts.effective.sub}</small></dd></div>
          <div><dt>Realized at {HORIZON_NAME[horizon]}</dt><dd><span className="v8-figure">{readouts.realized.main}</span><small className="v8-figure">{readouts.realized.sub}</small></dd></div>
          <div><dt>Impact at {HORIZON_NAME[horizon]}</dt><dd><span className="v8-figure">{readouts.impact.main}</span><small className="v8-figure">{readouts.impact.sub}</small></dd></div>
        </dl>
      </div>

      <div className="v8-insp-stage" id={`${uid}-stage`} role="tabpanel">
        {!still ? <div className="v8-insp-poster" data-hidden={ready ? 'true' : 'false'}>{poster}</div> : null}
        <canvas ref={canvas} className="v8-insp-canvas" data-ready={ready ? 'true' : 'false'} data-inspector-canvas tabIndex={0} role="img"
          aria-label={`Trade inspector, ${LEVEL_ITEMS.find((l) => l.id === level)?.ariaLabel} level. Use the arrow keys to step through ${level === '24h' || level === '1h' ? 'cells' : 'prints'}.`}
          aria-describedby={`${uid}-facts`}
          onPointerMove={(e: PointerEvent) => select(e)} onPointerDown={(e: PointerEvent) => select(e)} onPointerLeave={() => { cross.current = null; setReadout(''); draw() }}
          onKeyDown={onKey} />
        {problem ? <p className="v8-insp-problem" role="status">{problem}</p> : null}
      </div>
      <ul id={`${uid}-facts`} className="v8-sr-only">{facts.map((f) => <li key={f}>{f}</li>)}</ul>

      <div className="v8-insp-foot">
        <p className="v8-insp-readline v8-figure" aria-live="polite">{readout || 'Move over the chart, or focus it and use the arrow keys, to read one print or cell.'}</p>
        <div className="v8-insp-legend" aria-label="Legend">
          <span><i className="v8-key v8-key-buy" aria-hidden="true" />Buyer-initiated print</span>
          <span><i className="v8-key v8-key-sell" aria-hidden="true" />Seller-initiated print</span>
          <span><i className="v8-key v8-key-fill" aria-hidden="true" />The fill</span>
        </div>
        <div className="v8-insp-horizon">
          <span className="v8-caption v8-muted" id={`${uid}-h`}>Later mid after</span>
          <SegmentedTabs label="Horizon" items={HORIZONS} value={horizon} onChange={(h) => setHorizon(h as Horizon)} size="sm" />
        </div>
      </div>
    </div>
  )
}
