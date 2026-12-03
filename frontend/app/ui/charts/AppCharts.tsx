'use client'

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { money } from '../../lib/format'
import { clockTick, niceDomain, niceTicks, niceTimeTicksMin, padRange, priceAxis, priceDecimals } from './ticks'
import { placementLine } from '../../dashboard/placementLine'

/**
 * Design v5 charts (PROPOSAL §6), Recharts, loaded only by the pages that draw them (`next/dynamic`). Every value drawn is a served
 * value passed through; nothing is summed or averaged here. Axis titles are plain HTML under or over the plot, so they can never
 * overlap the ticks; tick labels are 12 px in the secondary ink (AA); marks differ in shape where colour alone would carry identity.
 * Bars grow only on first view and never under reduced motion.
 */
const tick = { fontSize: 12, fill: 'var(--ui-graphite)' }
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Box({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-ui-rule bg-ui-raised px-3 py-2 text-[13px] text-ui-ink shadow-ui">{children}</div>
}

/** One type's three cost parts in dollars, as the server served them (`byType.<type>`: execution, unfilled = opportunity, fees). */
export interface TypeRow { type: string; execution: number; unfilled: number; fees: number; orders: number }
const PARTS: Array<{ key: 'fees' | 'unfilled' | 'execution'; label: string; color: string }> = [
  { key: 'fees', label: 'Fees', color: 'var(--ui-series-1)' },
  { key: 'unfilled', label: 'Unfilled orders (modelled)', color: 'var(--ui-series-2)' },
  { key: 'execution', label: 'Execution', color: 'var(--ui-series-3)' },
]

/**
 * "By order type": one labelled stacked horizontal bar per type, in the style of "Where the cost came from". A part that is not
 * positive has no width: it is named beside the bar with its dollars (a price improvement is said so), never drawn as a bar to the
 * left of zero, so the axis starts at $0 and its ticks are round values. The legend is HTML, so it wraps and is never clipped.
 */
export function TypeBars({ rows }: { rows: TypeRow[] }) {
  const data = rows.map((r) => ({ ...r, fees: Math.max(r.fees, 0), unfilled: Math.max(r.unfilled, 0), execution: Math.max(r.execution, 0) }))
  const [, top] = niceDomain(0, Math.max(0, ...data.map((r) => r.fees + r.unfilled + r.execution)))   // round end, round ticks
  const xTicks = niceTicks(0, top)
  return (
    <figure className="m-0 flex flex-col gap-2" data-testid="type-bars">
      <div className="h-[170px] w-full" role="img" aria-label={`Cost by order type: ${rows.map((r) => `${r.type}, ${money(r.fees)} fees, ${money(r.unfilled)} unfilled, ${money(r.execution)} execution`).join('; ')}`}>
        {/* initialDimension: without it the container measures -1 x -1 on its first render and Recharts prints a console warning (console audit, 2026-12-03) */}
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 170 }}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap="28%">
            <CartesianGrid horizontal={false} stroke="var(--ui-grid)" />
            <XAxis type="number" domain={[0, top]} ticks={xTicks} tick={tick} stroke="var(--ui-axis)" tickFormatter={(v: number) => `$${v}`} />
            <YAxis type="category" dataKey="type" tick={{ ...tick, fontSize: 13, fill: 'var(--ui-ink)' }} stroke="var(--ui-axis)" width={108} />
            <ReferenceLine x={0} stroke="var(--ui-axis)" />
            <Tooltip cursor={{ fill: 'var(--ui-overlay)' }} content={({ active, payload }) => {
              const r = active && (payload?.[0]?.payload as TypeRow | undefined)
              return r ? <Box><strong>{r.type}</strong> ({r.orders} orders)<br />{PARTS.map((p) => <span key={p.key} className="block">{p.label}: {money(rows.find((x) => x.type === r.type)![p.key])}</span>)}</Box> : null
            }} />
            {PARTS.map((p) => <Bar key={p.key} dataKey={p.key} stackId="cost" fill={p.color} isAnimationActive={!reduced()} animationDuration={300} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-[12px] text-ui-graphite">Cost ($)</p>
      <ul className="flex flex-col gap-0.5 text-[13px] text-ui-graphite">
        {rows.flatMap((r) => PARTS.filter((p) => r[p.key] <= 0).map((p) => (
          <li key={`${r.type}-${p.key}`}>{r.type}: {p.label.toLowerCase()} {r[p.key] < 0 ? `${money(r[p.key])}, better than the market, not drawn` : `${money(r[p.key])}, no width`}</li>
        )))}
      </ul>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ui-graphite">
        {PARTS.map((p) => <span key={p.key} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: p.color }} />{p.label}</span>)}
      </figcaption>
    </figure>
  )
}

/** One day of "Cost per day": the served total of the day (null: no column) and, when comparing, the served total of the day at the same index of the previous period. */
export interface DayColumn { day: string; label: string; orders: number; total: number | null; totalText: string; prev: number | null; prevDay: string | null; prevText: string | null }

/**
 * "Cost per day": one column per UTC day, the day's total cost in dollars as the server summed it (nothing is added up here). With a
 * comparison the previous period is a second, lighter column beside it, day by day. The axis starts at or below $0 with round
 * ticks; a day with no orders has no column. The tooltip names the day, its orders and the previous period's day it is set against.
 */
export function DayColumns({ rows, compare }: { rows: DayColumn[]; compare: boolean }) {
  const values = rows.flatMap((r) => [r.total, compare ? r.prev : null]).filter((v): v is number => v !== null)
  const [lo, hi] = niceDomain(Math.min(0, ...values), Math.max(0, ...values))
  const yTicks = niceTicks(lo, hi)
  return (
    <figure className="m-0 flex flex-col gap-1.5" data-testid="cost-by-day-chart">
      <p className="text-[12px] text-ui-graphite">Cost ($)</p>
      <div className="h-[240px] w-full" role="img" aria-label="Cost per day: a column for the total cost of each day's orders. The same values are in the table below.">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 240 }}>
          <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 4, left: 0 }} barGap={2} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="var(--ui-grid)" />
            <XAxis dataKey="label" tick={tick} stroke="var(--ui-axis)" interval="preserveStartEnd" minTickGap={14} />
            <YAxis domain={[lo, hi]} ticks={yTicks} tick={tick} stroke="var(--ui-axis)" tickFormatter={(v: number) => money(v) ?? ''} width={58} />
            <ReferenceLine y={0} stroke="var(--ui-axis)" />
            <Tooltip cursor={{ fill: 'var(--ui-overlay)' }} content={({ active, payload }) => {
              const r = active && (payload?.[0]?.payload as DayColumn | undefined)
              return r ? <Box><strong>{r.day}</strong> ({r.orders} {r.orders === 1 ? 'order' : 'orders'})<br />Total cost: {r.totalText}
                {compare && r.prevDay ? <><br />Against {r.prevText} on {r.prevDay}</> : null}</Box> : null
            }} />
            {compare ? <Bar dataKey="prev" fill="var(--ui-series-1)" fillOpacity={0.3} isAnimationActive={false} /> : null}
            <Bar dataKey="total" fill="var(--ui-series-1)" isAnimationActive={!reduced()} animationDuration={300} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-[12px] text-ui-graphite">Day (UTC)</p>
    </figure>
  )
}

export interface TradePoint { t: number; price: number; side: 'buyer' | 'seller'; qty: number }
export interface FillPoint { t: number; price: number; qty: number }
const clockMs = (t: number) => new Date(t).toISOString().slice(11, 23)
const pxWith = (d: number) => (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })

/**
 * Public trades around one order: time (UTC, milliseconds) by price, buyer- and seller-initiated in two shapes, the order's fills as
 * larger diamonds, the order's placement time as a dashed line inside the axis range. Values are the stored public trades and the
 * served fills. The legend lists only the marks that are drawn.
 */
export function PricePrintsChart({ trades, fills, quote, placedMs, source }: { trades: TradePoint[]; fills: FillPoint[]; quote: string; placedMs: number; source?: string }) {
  const buyer = trades.filter((t) => t.side === 'buyer'), seller = trades.filter((t) => t.side === 'seller')
  // round time ticks and the price decimals of the stored trades (the symbol's tick size): reviewer items of design v5 step 5.
  // Design v5 (2026-11-26, step 2): the x range is the fills' window (the stored public trades and the fills), padded; the placement
  // time never widens it. Placed inside the range: a dashed line. Placed before it: a sentence above the chart, not a line off the axis.
  const times = [...trades.map((t) => t.t), ...fills.map((f) => f.t)]
  const [lo, hi] = padRange(Math.min(...times), Math.max(...times))   // padded, so the first and last mark are not on an edge
  const { ticks, step } = niceTimeTicksMin(lo, hi, 3)
  const placedInside = placedMs >= lo && placedMs <= hi
  const placedText = placedInside || !fills.length ? null : placementLine(placedMs, Math.min(...fills.map((f) => f.t)))
  const prices = [...trades.map((t) => t.price), ...fills.map((f) => f.price)]
  const decimals = priceDecimals(prices)
  const px = pxWith(decimals)
  const yAxis = priceAxis(prices, decimals)   // round steps, multiples of the tick size, padded
  const yWidth = 14 + 8 * Math.max(...yAxis.ticks.map((t) => px(t).length), 4)   // the receipt's 12 px monospace labels are about 7.3 px a character
  const labelRight = placedMs > (lo + hi) / 2
  return (
    <figure className="m-0 flex flex-col gap-1" aria-label={`Public trades around the order: ${trades.length} trades and ${fills.length} fills`} data-testid="receipt-price-chart">
      {placedText ? <p className="text-[14px] text-ui-ink" data-testid="receipt-placement">{placedText}</p> : null}
      <p className="text-[12px] text-ui-graphite">Price ({quote})</p>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 220 }}>
          <ScatterChart margin={{ top: 22, right: 12, bottom: 4, left: 4 }}>
            <CartesianGrid stroke="var(--ui-grid)" />
            <XAxis type="number" dataKey="t" tick={tick} stroke="var(--ui-axis)" tickFormatter={(t: number) => clockTick(t, step)} ticks={ticks} interval={0}
              domain={[lo, hi]} allowDataOverflow />
            <YAxis type="number" dataKey="price" tick={tick} stroke="var(--ui-axis)" domain={yAxis.domain} ticks={yAxis.ticks} allowDataOverflow width={yWidth} tickFormatter={px} />
            <ZAxis range={[40, 40]} />
            {/* the label sits in the top margin, above the plot: the ticks are on the left and bottom, so it can overlap none of them */}
            {placedInside ? (
              <ReferenceLine x={placedMs} stroke="var(--ui-graphite)" strokeDasharray="4 3" label={({ viewBox }: { viewBox?: { x?: number; y?: number } }) => (
                <text x={(viewBox?.x ?? 0) + (labelRight ? -4 : 4)} y={(viewBox?.y ?? 0) - 7} textAnchor={labelRight ? 'end' : 'start'} fontSize={12} fill="var(--ui-graphite)">Order placed</text>
              )} />
            ) : null}
            <Tooltip content={({ active, payload }) => {
              const p = active && (payload?.[0]?.payload as (TradePoint & FillPoint) | undefined)
              return p ? <Box>{'side' in p && p.side ? `Public trade, ${p.side}-initiated` : 'Your fill'}<br />{px(p.price)} {quote}, quantity {p.qty}<br />{clockMs(p.t)} UTC</Box> : null
            }} />
            <Scatter name="Buyer-initiated public trade" data={buyer} fill="var(--ui-series-1)" shape="triangle" isAnimationActive={false} />
            <Scatter name="Seller-initiated public trade" data={seller} fill="var(--ui-series-2)" shape="circle" isAnimationActive={false} />
            <Scatter name="Your fill" data={fills} fill="var(--ui-ink)" shape="diamond" isAnimationActive={false}>
              {fills.map((_, i) => <Cell key={i} stroke="var(--ui-raised)" strokeWidth={2} />)}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="text-center text-[12px] text-ui-graphite">Time (UTC)</p>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ui-graphite">
        {buyer.length ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ color: 'var(--ui-series-1)' }}>▲</span>Public trade, buyer-initiated (a buyer took the offer)</span> : null}
        {seller.length ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ color: 'var(--ui-series-2)' }}>●</span>Public trade, seller-initiated (a seller hit the bid)</span> : null}
        {placedInside ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 border-l border-dashed border-current" />Order placed</span> : null}
        {fills.length ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2 rotate-45 bg-ui-ink" />Your fill</span> : null}
      </figcaption>
      {source ? <p className="text-[12px] text-ui-graphite">{source}</p> : null}
    </figure>
  )
}
