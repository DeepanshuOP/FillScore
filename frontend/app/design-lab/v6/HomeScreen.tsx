'use client'

import { useEffect, useRef, useState } from 'react'
import { niceTicks } from '../../ui/charts/ticks'
import { bps, money, textTime } from '../../lib/format'
import { formatUsd } from '../../ui/format'
import { isUnfilled } from '../../dashboard/ordersTable'
import { useHomeData } from './useHomeData'
import type { Phase } from './loadMachine'

export type Variant = 'a' | 'b' | 'c'
export type HomeView = NonNullable<ReturnType<typeof useHomeData>['view']>

const NAV = ['Home', 'Costs', 'Orders', 'Fills', 'Flagged orders', 'Comparisons', 'AI review', 'Reports', 'Check an export', 'Docs', 'Settings']
const WAKING = 'The server is starting (free tier, up to a minute). Figures appear when it answers.'

/**
 * The app Home screen of the three v6 prototypes. Real data: the same public routes as the production Home, read through the
 * production view models; every figure printed is a served value, formatted. One chart, one strip of figures, two ranked tables
 * with a bar behind each row (DIRECTION.md P7; the bar widths are layout, as in the production charts). The provenance banner and
 * a source line sit with the numbers (P1). The blocks are exported so a landing scene can show part of the same data without
 * fetching twice or printing a second copy of the page.
 */
export function ProvenanceBanner() {
  return <p className="v6h__banner" data-testid="v6-provenance"><strong>Demo account</strong> · synthetic trader, real Binance prices · read-only</p>
}

export function WaitState({ phase, retry }: { phase: Phase; retry: () => void }) {
  return (
    <div className="v6h__wait" role="status" data-testid="v6-home-state" data-phase={phase}>
      {phase === 'not-loaded' ? (
        <p>Not loaded: the service did not answer. <button type="button" onClick={retry} className="v6-btn">Retry</button></p>
      ) : (
        <p>{phase === 'loading' ? 'Reading the audit.' : WAKING}</p>
      )}
      <div className="v6h__skeleton" aria-hidden="true"><i /><i /><i /><i /></div>
    </div>
  )
}

export function Tiles({ view }: { view: HomeView }) {
  return (
    <section className="v6h__strip v6-rise" aria-label="Key figures" data-testid="v6-tiles">
      {view.tiles.map((t) => (
        <div key={t.id} className="v6h__tile" data-tile={t.id}>
          <p className="v6h__label">{t.label}</p>
          <p className="v6h__figure">{t.value}</p>
          {t.sub ? <p className="v6h__sub">{t.sub}</p> : null}
        </div>
      ))}
      <p className="v6h__source">Source: the demo orders, measured against Binance public trades. Fees are at the published rate, not independently measured.</p>
    </section>
  )
}

export function ChartCard({ view, id }: { view: HomeView; id: string }) {
  return (
    <section className="v6h__chart v6-rise" aria-labelledby={id} data-block="chart">
      <h2 id={id}>Cost per day</h2>
      <p className="v6h__sentence">The total cost of the orders placed each day (UTC). A day with no orders has no column.</p>
      <DayColumns view={view.days} />
    </section>
  )
}

export function TopCard({ view, id }: { view: HomeView; id: string }) {
  const max = Math.max(...view.top.map((o) => Math.abs(o.cost?.usd ?? 0)), 1e-9)
  return (
    <section className="v6h__table v6-rise" aria-labelledby={id} data-block="top">
      <h2 id={id}>Costliest orders</h2>
      <p className="v6h__sentence">The six orders with the highest cost, paid or modelled.</p>
      {view.top.length === 0 ? <p className="v6h__sentence">No order has a measured cost yet.</p> : (
        <ol className="v6h__rows" data-testid="v6-costliest">
          {view.top.map((o) => (
            <li key={o.key} style={{ ['--w' as string]: `${(Math.abs(o.cost?.usd ?? 0) / max) * 100}%` }}>
              <span className="v6h__name">{o.symbol}, {o.side === 'BUY' ? 'buy' : 'sell'} {o.type.toLowerCase()}<small>{textTime(o.when)}</small></span>
              <span className="v6h__val">{money(o.cost?.usd ?? null)}<small>{isUnfilled(o) ? 'modelled, not paid' : bps(o.cost?.bps ?? null)}</small></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function TermsCard({ view, id }: { view: HomeView; id: string }) {
  const max = Math.max(...(view.bars?.rows ?? []).map((r) => Math.abs(r.value)), 1e-9)
  return (
    <section className="v6h__table v6-rise" aria-labelledby={id} data-block="terms">
      <h2 id={id}>Where the cost came from</h2>
      <p className="v6h__sentence">{view.bars ? view.bars.summary : 'insufficient data: no cost terms were served.'}</p>
      {view.bars ? (
        <ol className="v6h__rows" data-testid="v6-terms">
          {view.bars.rows.map((r) => (
            <li key={r.label} className={r.value < 0 ? 'is-neg' : undefined} style={{ ['--w' as string]: `${(Math.abs(r.value) / max) * 100}%` }}>
              <span className="v6h__name">{r.label}{r.note ? <small>{r.note}</small> : null}</span>
              <span className="v6h__val">{r.valueLabel ?? formatUsd(r.value)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

export function HomeScreen({ variant, userId = 'demo-moderate' }: { variant: Variant; userId?: string }) {
  const { phase, view, retry } = useHomeData(userId)
  return (
    <div className={`v6h v6h--${variant}`} data-testid={`v6-home-${variant}`}>
      <aside className="v6h__side" aria-label="Prototype navigation (not linked)">
        <p className="v6h__brand">FillScore</p>
        <ul>{NAV.map((n, i) => <li key={n} aria-current={i === 0 ? 'page' : undefined}>{n}</li>)}</ul>
      </aside>
      <div className="v6h__main">
        <ProvenanceBanner />
        <header className="v6h__head">
          <h1>Home</h1>
          <p>The demo trader&rsquo;s orders in January 2024, held against Binance public trades. Whole history, measured.</p>
        </header>
        {!view ? <WaitState phase={phase} retry={retry} /> : (
          <>
            <Tiles view={view} />
            <ChartCard view={view} id={`v6h-cpd-${variant}`} />
            <TopCard view={view} id={`v6h-top-${variant}`} />
            <TermsCard view={view} id={`v6h-terms-${variant}`} />
          </>
        )}
      </div>
    </div>
  )
}

function DayColumns({ view }: { view: HomeView['days'] }) {
  // the drawing is measured in real pixels, so a 12 px tick label is 12 px on a phone too (layout only; no value is computed from it)
  const holder = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(720)
  useEffect(() => {
    const el = holder.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [view])
  if (view.kind === 'state') return <p className="v6h__sentence">{view.text}</p>
  const rows = view.rows
  const vals = rows.map((r) => r.total).filter((v): v is number => v !== null)
  const hi = Math.max(...vals, 0)
  const lo = Math.min(...vals, 0)
  const ticks = niceTicks(lo, hi, 4)
  const top = ticks.length ? Math.max(ticks[ticks.length - 1], hi) : hi || 1
  const bottom = ticks.length ? Math.min(ticks[0], lo) : lo
  const W = width, H = 220, L = 52, B = 26, T = 8, R = 8
  const sy = (v: number) => T + (1 - (v - bottom) / (top - bottom || 1)) * (H - T - B)
  const cw = (W - L - R) / rows.length
  return (
    <figure className="v6h__fig" ref={holder}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Cost per day: ${rows.length} days, one column each`} className="v6h__svg" data-testid="v6-days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} className="v6h__grid" />
            <text x={L - 6} y={sy(t) + 4} textAnchor="end" className="v6h__tick">{formatUsd(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => r.total === null ? null : (
          <rect key={r.day} x={L + i * cw + cw * 0.15} width={cw * 0.7} y={Math.min(sy(r.total), sy(0))} height={Math.max(1, Math.abs(sy(r.total) - sy(0)))} className="v6h__col">
            <title>{r.label}: {r.totalText}, {r.orders} orders</title>
          </rect>
        ))}
        {[0, Math.floor(rows.length / 2), rows.length - 1].map((i) => (
          <text key={i} x={L + i * cw + cw / 2} y={H - 6} textAnchor="middle" className="v6h__tick">{rows[i].label}</text>
        ))}
      </svg>
      <figcaption className="v6h__sentence">Each column is one day&rsquo;s served total cost; the axis shows dollars.</figcaption>
    </figure>
  )
}
