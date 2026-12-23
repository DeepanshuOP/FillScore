'use client'

import { CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { clockTick, niceTimeTicksMin, padRange, priceAxis, priceDecimals } from './ticks'
import { placementLine } from '../../dashboard/placementLine'

/**
 * The receipt's chart (design v5, PROPOSAL §6), Recharts, loaded only by the receipt (`next/dynamic`). Every value drawn is a served
 * value passed through; nothing is summed or averaged here. Axis titles are plain HTML under or over the plot, so they can never
 * overlap the ticks; tick labels are 12 px in the secondary ink (AA); marks differ in shape where colour alone would carry identity.
 * The cost charts are plain HTML (CostDays.tsx, TypeBars.tsx).
 */
const tick = { fontSize: 12, fill: 'var(--ui-graphite)' }

function Box({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-ui-rule bg-ui-raised px-3 py-2 text-[13px] text-ui-ink shadow-ui">{children}</div>
}

export interface TradePoint { t: number; price: number; side: 'buyer' | 'seller'; qty: number }
export interface FillPoint { t: number; price: number; qty: number }
const clockMs = (t: number) => new Date(t).toISOString().slice(11, 23)
const pxWith = (d: number) => (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })

/**
 * Public trades around one order: time (UTC, milliseconds) by price, buyer- and seller-initiated in two shapes, the order's fills as
 * larger diamonds, the order's placement time as a dashed line inside the axis range. Values are the stored public trades and the
 * served fills. The legend lists only the marks that are drawn. `fillName` says whose fill it is (`app/lib/voice.ts`).
 */
export function PricePrintsChart({ trades, fills, quote, placedMs, source, fillName = 'Your fill' }: { trades: TradePoint[]; fills: FillPoint[]; quote: string; placedMs: number; source?: string; fillName?: string }) {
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
          <ScatterChart margin={{ top: 22, right: 40, bottom: 4, left: 4 }}>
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
              return p ? <Box>{'side' in p && p.side ? `Public trade, ${p.side}-initiated` : fillName}<br />{px(p.price)} {quote}, quantity {p.qty}<br />{clockMs(p.t)} UTC</Box> : null
            }} />
            <Scatter name="Buyer-initiated public trade" data={buyer} fill="var(--ui-series-1)" shape="triangle" isAnimationActive={false} />
            <Scatter name="Seller-initiated public trade" data={seller} fill="var(--ui-series-2)" shape="circle" isAnimationActive={false} />
            <Scatter name={fillName} data={fills} fill="var(--ui-ink)" shape="diamond" isAnimationActive={false}>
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
        {fills.length ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-2 rotate-45 bg-ui-ink" />{fillName}</span> : null}
      </figcaption>
      {source ? <p className="text-[12px] text-ui-graphite">{source}</p> : null}
    </figure>
  )
}
