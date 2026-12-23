'use client'

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { formatPrice, formatQty, heroEntries, heroTape, utcTime, type TapeEntry } from '../../lib/landing/heroData'

const ALL = heroEntries()
const PRICED = ALL.filter((e): e is Exclude<TapeEntry, { kind: 'quote' }> => e.kind !== 'quote')
const QUOTE = ALL.find((e) => e.kind === 'quote') as Extract<TapeEntry, { kind: 'quote' }>
const T0 = Math.min(...ALL.map((e) => e.ts)) - 150
const T1 = Math.max(...ALL.map((e) => e.ts)) + 150
const LO = Math.min(...PRICED.map((e) => e.price)) - 0.6
const HI = Math.max(...PRICED.map((e) => e.price), QUOTE.ask) + 0.6
const x = (ts: number) => (ts - T0) / (T1 - T0)
const y = (p: number) => (HI - p) / (HI - LO)
const pct = (v: number) => `${(v * 100).toFixed(2)}%`
/** Mark size by area, so ten times the quantity is ten times the ink; between 8 and 30 px. */
const size = (qty: number) => Math.min(30, Math.max(8, Math.sqrt(qty) * 90))
const FIRST_FILL = PRICED.findIndex((e) => e.kind === 'fill')

const words = (e: (typeof PRICED)[number]) => (e.kind === 'fill'
  ? `the order sold ${formatQty(e.qty)} BTC at ${formatPrice(e.price)}, fill ${e.n} of ${e.of}`
  : `${e.buyerInitiated ? 'a buyer' : 'a seller'} traded ${formatQty(e.qty)} BTC at ${formatPrice(e.price)}`)

/**
 * The public prints around one demo order, each at its time and price, with the order's own fills in ink. The line under the plot names
 * the mark under the pointer; for the keyboard the plot is one slider over the marks in time order.
 */
export function OrderPlot() {
  const [i, setI] = useState(FIRST_FILL)
  const e = PRICED[i]
  const point = (ev: PointerEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect()
    const px = ev.clientX - r.left, py = ev.clientY - r.top
    let best = 0, d = Infinity
    PRICED.forEach((m, k) => {
      const q = (x(m.ts) * r.width - px) ** 2 + ((y(m.price) * r.height - py) * 0.6) ** 2
      if (q < d) { d = q; best = k }
    })
    setI(best)
  }
  const key = (ev: KeyboardEvent) => {
    const to = ev.key === 'ArrowRight' ? i + 1 : ev.key === 'ArrowLeft' ? i - 1 : ev.key === 'Home' ? 0 : ev.key === 'End' ? PRICED.length - 1 : null
    if (to === null) return
    ev.preventDefault()
    setI(Math.min(PRICED.length - 1, Math.max(0, to)))
  }
  const said = `${utcTime(e.ts)} UTC, ${words(e)}`
  return (
    <div className="s-order">
      <div className="s-play-head">
        <p>{heroTape.symbol}, 28 January 2024</p>
        <ul aria-hidden="true"><li><i className="v8-key v8-key-buy" />Buyer</li><li><i className="v8-key v8-key-sell" />Seller</li><li><i className="v8-key v8-key-fill" />This order</li></ul>
      </div>
      <div className="s-order-plot" role="slider" tabIndex={0} aria-label="Public prints around one order, choose a print" aria-valuemin={1} aria-valuemax={PRICED.length} aria-valuenow={i + 1} aria-valuetext={said}
        onPointerMove={point} onPointerDown={point} onKeyDown={key}>
        <span className="s-order-line" style={{ top: pct(y(QUOTE.ask)) }}><small>ask {formatPrice(QUOTE.ask)}</small></span>
        <span className="s-order-line" data-low="true" style={{ top: pct(y(QUOTE.bid)) }}><small>bid {formatPrice(QUOTE.bid)}</small></span>
        <span className="s-order-placed" style={{ left: pct(x(QUOTE.ts)) }}><small>order placed</small></span>
        {PRICED.map((m, k) => (
          <i key={k} data-kind={m.kind === 'fill' ? 'fill' : m.buyerInitiated ? 'buy' : 'sell'} data-on={k === i}
            style={{ left: pct(x(m.ts)), top: pct(y(m.price)), '--s': `${size(m.qty).toFixed(1)}px` } as CSSProperties} />
        ))}
      </div>
      <p className="s-order-read"><span>{utcTime(e.ts)}</span> {words(e)}</p>
    </div>
  )
}
