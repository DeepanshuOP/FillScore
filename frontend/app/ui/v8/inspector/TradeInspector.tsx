'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { SegmentedTabs, type TabItem } from '../SegmentedTabs'
import { useReducedMotion } from '../useReducedMotion'
import { decodeDensity, decodePrints, type Density, type Prints } from './decode'
import { PANEL_MAX, drawInspector, plotRect, type CalloutState, type Cross, type Layer, type Palette } from './draw'
import { easeInOut, fitPrices, makeScale, nearestIndex, tileAlphas, tourAt, type View } from './geometry'
import { INSIGHT_LEVELS, cellReadout, levelFacts, printReadout, readoutsFor, splitWords, viewOf, type Horizon, type InspectorManifest, type LevelId } from './inspectorModel'
import { TileError, loadTile } from './loadTile'

const LEVEL_ITEMS: TabItem[] = [
  { id: '24h', label: '24h', ariaLabel: '24 hours' }, { id: '1h', label: '1h', ariaLabel: '1 hour' }, { id: '1m', label: '1m', ariaLabel: '1 minute' },
  { id: '10s', label: '10s', ariaLabel: '10 seconds' }, { id: '1s', label: '1s', ariaLabel: '1 second' }, { id: '5m', label: '+5m', ariaLabel: 'plus 5 minutes' },
]
const HORIZONS: TabItem[] = [{ id: '1', label: '1 s' }, { id: '15', label: '15 s' }, { id: '60', label: '1 min' }, { id: '300', label: '5 min' }]
const HORIZON_NAME: Record<string, string> = { '1': '1 s', '15': '15 s', '60': '1 min', '300': '5 min' }

type Loaded =
  | { kind: 'density'; cells: Density; grid: { t0Ms: number; dtMs: number; p0Ticks: number; dpTicks: number }; index: Map<number, number> }
  | { kind: 'prints'; prints: Prints }

/** The camera: its window, the two tiles it is between (`u` of the way; `out` when the window grows) and the height of the lower panel. */
type Anim = { view: View; from: string; to: string; u: number; out: boolean; panel: number; raf: number }
/** A place the camera goes through. `at` is the offset of the fill's label card from the fill there. */
type Stop = { level: LevelId; view: View; tile: string; panel: number; at: { dx: number; dy: number } | null }

const ZOOM_MS = 700
/** The opening zoom, from the day into the second of the sale: long enough to see each scale pass, eased at both ends. */
const INTRO_MS = 5200
const STEPS = 160
const INTRO: LevelId[] = ['24h', '1h', '1m', '10s', '1s']
const gentle = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u)
const wantsStill = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function readPalette(el: HTMLElement): Palette {
  const cs = getComputedStyle(el)
  const v = (n: string) => cs.getPropertyValue(`--v8-${n}`).trim()
  return { page: v('page'), card: v('card'), stage: v('stage'), ink: v('ink'), inkOn: v('ink-on'), muted: v('muted'), faint: v('faint'), hairline: v('hairline'), buy: v('buy'), sell: v('sell'), focus: v('focus') }
}

/**
 * The Trade Inspector: one real fill, zoomed from a day to a second and then forward five minutes, drawn on a 2D canvas from the
 * v7 tiles. Tabs animate the camera (no scroll hijacking). A still image (`poster`) is in the page first and is the LCP element; the
 * canvas takes over when the first tile has loaded. If a tile does not load within the time limit, the still stays and the page says so.
 *
 * `intro`: the first time most of the chart is on screen, the camera goes once from the day into the second of the fill. Any touch, click
 * or key stops it where it is. With reduced motion the chart opens on that last view instead.
 */
export function TradeInspector({ manifest, tilesBase, poster, still = false, intro = false }: { manifest: InspectorManifest; tilesBase: string; poster?: ReactNode; still?: boolean; intro?: boolean }) {
  const uid = useId()
  const reduced = useReducedMotion()
  const [level, setLevel] = useState<LevelId>('24h')
  const [horizon, setHorizon] = useState<Horizon>('300')
  const [ready, setReady] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [coloured, setColoured] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [readout, setReadout] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tiles = useRef<Record<string, Loaded>>({})
  const anim = useRef<Anim | null>(null)
  const cross = useRef<Cross>(null)
  const callout = useRef<CalloutState>({ card: null })
  const palette = useRef<Palette | null>(null)
  const fonts = useRef({ mono: 'ui-monospace, monospace', body: 'system-ui, sans-serif' })
  const levelRef = useRef<LevelId>('24h')
  const horizonRef = useRef<Horizon>('300')
  const reducedRef = useRef(reduced)
  useEffect(() => { reducedRef.current = reduced }, [reduced])

  const readouts = useMemo(() => readoutsFor(manifest, horizon), [manifest, horizon])
  const sale = manifest.figures.sideLabel === 'SELL' ? 'sale' : 'purchase'
  const words = splitWords(manifest.figures.sideLabel, HORIZON_NAME[horizon])
  const facts = useMemo(() => levelFacts(manifest, level), [manifest, level])

  const layersNow = useCallback((): Layer[] => {
    const a = anim.current
    if (!a) return []
    const mk = (name: string, alpha: number): Layer | null => {
      const t = tiles.current[name]
      if (!t) return null
      return t.kind === 'density' ? { kind: 'density', alpha, cells: t.cells, grid: t.grid } : { kind: 'prints', alpha, prints: t.prints }
    }
    if (a.from === a.to) return [mk(a.to, 1)].filter((x): x is Layer => x !== null)
    const k = tileAlphas(a.u, a.out)
    const to = mk(a.to, tiles.current[a.from] ? k.to : 1)
    const from = mk(a.from, to ? k.from : 1)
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
    const drawn = drawInspector({ state: callout.current, ctx, width: w, height: h, palette: palette.current, fonts: fonts.current, view: a.view, layers: layersNow(), level: levelRef.current, panelFrac: a.panel, manifest, horizon: horizonRef.current, cross: cross.current })
    setColoured(drawn.coloured)   // the legend names the colours only while the chart has them
  }, [layersNow, manifest])

  const loadOne = useCallback(async (name: string): Promise<boolean> => {
    if (tiles.current[name]) return true
    const meta = manifest.tiles[name]
    try {
      const buf = await loadTile(`${tilesBase}/${meta.file}`, { timeoutMs: 10_000 })
      if (meta.kind === 'density') {
        const cells = decodeDensity(buf)
        const index = new Map<number, number>()
        for (let i = 0; i < cells.ti.length; i++) index.set(cells.ti[i] * meta.grid!.nP + cells.pi[i], i)
        tiles.current[name] = { kind: 'density', cells, grid: meta.grid!, index }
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

  // start: the first view's tile, then the others one by one so the tabs answer at once
  useEffect(() => {
    let dead = false
    const cv = canvas.current
    if (!cv || !box.current) return
    palette.current = readPalette(box.current)
    const cs = getComputedStyle(box.current)
    fonts.current = { mono: cs.getPropertyValue('--v8-font-mono').trim() || fonts.current.mono, body: cs.getPropertyValue('--v8-font-body').trim() || fonts.current.body }
    const firstLevel: LevelId = intro && wantsStill() ? '1s' : '24h'
    const first = viewOf(manifest, firstLevel)
    anim.current = { view: first.view, from: first.tile, to: first.tile, u: 1, out: false, panel: 0, raf: 0 }
    ;(async () => {
      if (!(await loadOne(first.tile)) || dead) return
      if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready.catch(() => {})
      if (dead) return
      if (levelRef.current === '24h') { levelRef.current = firstLevel; setLevel(firstLevel) }
      draw()
      setReady(true)
      ;(window as unknown as { __inspectorReady?: boolean }).__inspectorReady = true
      for (const id of INSIGHT_LEVELS) { if (dead) return; const lv = viewOf(manifest, id); if (await loadOne(lv.tile)) draw() }
      if (!dead) setLoaded(true)
    })()
    return () => { dead = true; if (anim.current) cancelAnimationFrame(anim.current.raf) }
  }, [manifest, loadOne, draw, intro])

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
  const showLevel = useCallback((id: LevelId) => {
    levelRef.current = id
    setLevel(id)
    if (id === '5m') { horizonRef.current = '300'; setHorizon('300') }
  }, [])

  const fillAt = useCallback((view: View, panel: number) => {
    const cv = canvas.current!
    const sc = makeScale(view, plotRect(cv.clientWidth, cv.clientHeight, panel))
    return { x: sc.x(manifest.figures.tsMs), y: sc.y(manifest.figures.avgPrice * 100) }
  }, [manifest])

  /** A level as a place on the camera's way. Its card position comes from drawing it once; the frame that follows covers that drawing. */
  const stopOf = useCallback((id: LevelId): Stop => {
    const { view, tile } = viewOf(manifest, id)
    const panel = id === '5m' ? PANEL_MAX : 0
    const cv = canvas.current
    const ctx = cv?.getContext('2d')
    const t = tiles.current[tile]
    let at: Stop['at'] = null
    if (cv && ctx && t && palette.current && cv.clientWidth > 0) {
      const layer: Layer = t.kind === 'density' ? { kind: 'density', alpha: 1, cells: t.cells, grid: t.grid } : { kind: 'prints', alpha: 1, prints: t.prints }
      const { callout: placed } = drawInspector({ ctx, width: cv.clientWidth, height: cv.clientHeight, palette: palette.current, fonts: fonts.current, view, layers: [layer], level: id, panelFrac: panel, manifest, horizon: horizonRef.current, cross: null })
      const f = fillAt(view, panel)
      if (placed) at = { dx: placed.card.x - f.x, dy: placed.card.y - f.y }
    }
    return { level: id, view, tile, panel, at }
  }, [fillAt, manifest])

  /** Where the camera is now, on the tile that covers the whole window: a stopped zoom rests here and the next one starts here. */
  const rest = useCallback((a: Anim): Stop => {
    cancelAnimationFrame(a.raf)
    const tile = a.from === a.to || (a.out ? a.u > 0.2 : a.u > 0.8) ? a.to : a.from
    const f = fillAt(a.view, a.panel)
    const at = callout.current.at ?? (callout.current.card ? { dx: callout.current.card.x - f.x, dy: callout.current.card.y - f.y } : null)
    a.from = tile; a.to = tile; a.u = 1
    callout.current.at = null
    return { level: levelRef.current, view: a.view, tile, panel: a.panel, at }
  }, [fillAt])

  /** The price window of each step of a long zoom, fitted to the trades on screen there (from the finest tile that covers the time window). */
  const pricesAlong = useCallback((views: View[]) => {
    const p = manifest.figures.avgPrice * 100
    const focus = { t: manifest.figures.tsMs, p }
    const need = Array.from({ length: STEPS + 1 }, (_, k) => {
      if (k === 0 || k === STEPS) { const v = views[k ? views.length - 1 : 0]; return { lo: v.pLo, hi: v.pHi } }
      const { t0, t1 } = tourAt(views, focus, k / STEPS).view
      let lo = p, hi = p
      const see = (ticks: number) => { if (ticks < lo) lo = ticks; if (ticks > hi) hi = ticks }
      for (const name of ['prints10s', 'prints1min', 'hour2h', 'day24h']) {
        const t = tiles.current[name]
        if (t?.kind === 'prints') {
          const { ts, ticks } = t.prints
          if (ts[0] > t0 + 1000 || ts[ts.length - 1] < t1 - 1000) continue
          for (let i = 0; i < ts.length; i++) if (ts[i] >= t0 && ts[i] <= t1) see(ticks[i])
        } else if (t) {
          const { grid: g, cells: c } = t
          if (name !== 'day24h' && (g.t0Ms > t0 || g.t0Ms + (c.ti[c.ti.length - 1] + 1) * g.dtMs < t1)) continue
          for (let i = 0; i < c.ti.length; i++) { const at = g.t0Ms + (c.ti[i] + 0.5) * g.dtMs; if (at >= t0 && at <= t1) see(g.p0Ticks + (c.pi[i] + 0.5) * g.dpTicks) }
        }
        break
      }
      const pad = Math.max(hi - lo, 400) * 0.1
      return { lo: lo - pad, hi: hi + pad }
    })
    return fitPrices(need, p, 8)
  }, [manifest])

  const travel = useCallback((stops: Stop[], ms: number, ease: (u: number) => number, prices?: Array<{ lo: number; hi: number }>, done?: () => void) => {
    const a = anim.current
    if (!a) return
    const views = stops.map((s) => s.view)
    const focus = { t: manifest.figures.tsMs, p: manifest.figures.avgPrice * 100 }
    const t0 = performance.now()
    const tick = (now: number) => {
      const raw = Math.min(1, Math.max(0, (now - t0) / ms))
      const { i, v, view } = tourAt(views, focus, ease(raw))
      if (prices) {
        const k = ease(raw) * (prices.length - 1), a0 = prices[Math.floor(k)], a1 = prices[Math.ceil(k)], f = k % 1
        view.pLo = a0.lo + (a1.lo - a0.lo) * f; view.pHi = a0.hi + (a1.hi - a0.hi) * f
      }
      const s = stops[i], n = stops[i + 1]
      Object.assign(a, { view, from: s.tile, to: n.tile, u: v, out: n.view.t1 - n.view.t0 > s.view.t1 - s.view.t0, panel: s.panel + (n.panel - s.panel) * v })
      callout.current.at = s.at && n.at ? { dx: s.at.dx + (n.at.dx - s.at.dx) * v, dy: s.at.dy + (n.at.dy - s.at.dy) * v } : n.at ?? s.at
      if (v > 0.7 && levelRef.current !== n.level) showLevel(n.level)
      if (raw < 1) { draw(); a.raf = requestAnimationFrame(tick); return }
      a.from = a.to; a.u = 1
      callout.current.at = null
      draw()
      done?.()
    }
    tick(t0)
  }, [draw, manifest, showLevel])

  const goTo = useCallback((id: LevelId) => {
    const a = anim.current
    showLevel(id)
    if (!a || !canvas.current) return
    cross.current = null
    setReadout('')
    const from = rest(a)
    const to = stopOf(id)
    void loadOne(to.tile).then(() => draw())
    if (reducedRef.current) { Object.assign(a, { view: to.view, from: to.tile, to: to.tile, u: 1, panel: to.panel }); draw(); return }
    travel([from, to], ZOOM_MS, easeInOut)
  }, [draw, loadOne, rest, showLevel, stopOf, travel])

  // the opening zoom: once, when every tile is here and most of the chart is on screen; any touch, click or key ends it
  useEffect(() => {
    const el = box.current
    const stage = canvas.current?.parentElement
    if (!intro || !loaded || !el || !stage || wantsStill() || el.dataset.intro) return
    let seen = false, held = false, wait = 0
    const inputs = ['pointerdown', 'touchstart', 'keydown'] as const
    const end = (how?: 'done' | 'stopped' | 'taken') => {
      if (how) el.dataset.intro = how
      window.clearTimeout(wait)
      io.disconnect()
      for (const t of inputs) window.removeEventListener(t, onInput, true)
      for (const t of ['touchend', 'touchcancel']) window.removeEventListener(t, onRelease, true)
    }
    const stop = () => { if (anim.current) { rest(anim.current); draw() } }
    const onInput = (e: Event) => {
      if (el.dataset.intro === 'playing') { end('stopped'); stop(); return }
      // a finger may only be scrolling to the chart: wait until it lifts. A click or a key on the chart means the reader is already using it
      if (e.type === 'touchstart' || (e as Event & { pointerType?: string }).pointerType === 'touch') { held = true; window.clearTimeout(wait) }
      else if (e.target instanceof Node && el.contains(e.target)) end('taken')
    }
    const onRelease = () => { held = false; arm() }
    const play = () => {
      if (!seen || held || document.hidden || !anim.current) return
      if (levelRef.current !== '24h') { end('taken'); return }
      el.dataset.intro = 'playing'
      io.disconnect()
      const stops = INTRO.map(stopOf)
      travel(stops, INTRO_MS, gentle, pricesAlong(stops.map((s) => s.view)), () => end('done'))
    }
    const arm = () => { window.clearTimeout(wait); if (seen && !held && !el.dataset.intro) wait = window.setTimeout(play, 500) }
    const io = new IntersectionObserver((es) => { seen = es[es.length - 1].intersectionRatio >= 0.6; arm() }, { threshold: [0, 0.6] })
    io.observe(stage)
    for (const t of inputs) window.addEventListener(t, onInput, true)
    for (const t of ['touchend', 'touchcancel']) window.addEventListener(t, onRelease, true)
    return () => { if (el.dataset.intro === 'playing') { end('stopped'); stop() } else end() }
  }, [draw, intro, loaded, pricesAlong, rest, stopOf, travel])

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
          <div><dt>This {sale} cost</dt><dd><span className="v8-figure">{readouts.effective.main}</span><small className="v8-figure">{readouts.effective.sub}</small></dd></div>
          <div><dt>Exchange fee</dt><dd><span className="v8-figure">{readouts.fee.main}</span><small className="v8-figure">{readouts.fee.sub}</small></dd></div>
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
        <p className="v8-insp-readline v8-figure" aria-live="polite">{readout || 'Point at the chart, or use the arrow keys, to read the trades.'}</p>
        <div className="v8-insp-legend" aria-label="Legend">
          {coloured ? <>
            <span><i className="v8-key v8-key-buy" aria-hidden="true" />Buyer-initiated</span>
            <span><i className="v8-key v8-key-sell" aria-hidden="true" />Seller-initiated</span>
          </> : <span><i className="v8-key v8-key-line" aria-hidden="true" />Public trades</span>}
          <span><i className="v8-key v8-key-fill" aria-hidden="true" />This {sale}</span>
        </div>
        {level === '5m' ? (
          <div className="v8-insp-later">
            <div className="v8-insp-horizon">
              <span className="v8-caption v8-muted">Compare with the mid after</span>
              <SegmentedTabs label="Horizon" items={HORIZONS} value={horizon} onChange={(h) => setHorizon(h as Horizon)} size="sm" />
            </div>
            <dl aria-label="The same cost, split at a later mid">
              <div><dt>Impact</dt><dd><span className="v8-figure">{readouts.impact.main}</span><small className="v8-figure">{readouts.impact.sub}</small><p>{words.impact}</p></dd></div>
              <div><dt>Realized</dt><dd><span className="v8-figure">{readouts.realized.main}</span><small className="v8-figure">{readouts.realized.sub}</small><p>{words.realized}</p></dd></div>
            </dl>
          </div>
        ) : null}
      </div>
    </div>
  )
}
