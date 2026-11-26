import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { buttonClass } from '../../ui/buttonClass'
import { Fig } from '../../ui/Fig'
import { exactTitle } from '../../ui/format'
import { formatPrice, formatQty, formatSignedBps, formatUsd, heroCosts, heroEntries, heroTape, utcTime } from '../../lib/landing/heroData'
import { FEE_LINE } from '../../dashboard/receiptCopy'
import { DEMO_ENTRY } from './siteItems'
import { PrintOnce } from './PrintOnce'

/** The order's day from the fixture the receipt is cut from (the day of its public trades and of the order, UTC): "Jan 28, 2024". */
const DAY = new Date(`${heroTape.date}T00:00:00Z`).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const FILLS = heroEntries().flatMap((e) => (e.kind === 'fill' ? [e] : []))
const COSTS = [
  { ...heroCosts.spread, label: 'Spread paid', sub: true },
  { ...heroCosts.impactTiming, label: 'Impact and timing', sub: true },
  { ...heroCosts.fees, label: FEE_LINE, sub: false },
]

/**
 * The landing hero (design v5, PROPOSAL §5): the headline and one sentence on the left, the receipt of one demo order on the
 * right. The receipt is the production replay of that order (heroData.ts); each line is its own element with an index, so the
 * stylesheet can print them in one after the other, once per visit (landing.css, PrintOnce). The server renders the finished
 * frame: with no script, with reduced motion, or on a second visit nothing is hidden. On a phone the receipt follows the
 * buttons in the page's flow, so it can never sit over the headline.
 */
export function ReceiptHero() {
  let n = 0
  const line = () => ({ 'data-line': n++ }) as const
  return (
    <section className="fs-hero2" aria-labelledby="hero-title">
      <PrintOnce />
      <div className="fs-hero2-copy">
        <p className="fs-hero2-pill">Trade cost audit for crypto traders, read-only keys</p>
        <h1 id="hero-title" className="fs-hero2-h1">See what each of your trades cost.</h1>
        <p className="fs-hero2-lede">
          FillScore checks each of your fills against the exchange&apos;s public trades and writes down what it cost: spread, impact, fees.
          It audits the past and never tells you how to trade.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Link href={DEMO_ENTRY} className={buttonClass('primary', 'lg', 'no-underline')}>Try the demo<ArrowRight size={18} aria-hidden="true" /></Link>
          <Link href="/how-it-works" className={buttonClass('secondary', 'lg', 'no-underline')}>How it works</Link>
        </div>
      </div>
      <figure className="fs-hero2-figure">
        <article className="fs-receipt fs-hero-receipt" data-testid="hero-receipt" aria-label="Receipt of one demo order">
          <p className="fs-r-title" {...line()}>FillScore</p>
          <p className="c fs-lab" {...line()}>Order receipt</p>
          <p className="c fs-lab" {...line()}><span>{heroTape.symbol}</span> <span>{heroTape.side}</span> <span>{heroTape.type}</span></p>
          <p className="c fs-lab fs-dots" {...line()}><span>{DAY}</span><span>Synthetic trader, real prices</span></p>
          <hr {...line()} />
          <p className="fs-lab g" {...line()}>Fills (UTC)</p>
          {FILLS.map((f) => (
            <p key={f.n} className="fs-hero-line" {...line()}><span>{utcTime(f.ts).slice(0, 8)}</span> <span>{formatQty(f.qty)} @ {formatPrice(f.price)}</span></p>
          ))}
          <hr {...line()} />
          <p className="fs-lab g" {...line()}>Costs</p>
          {COSTS.map((c) => (
            <p key={c.label} className={`fs-hero-line fs-hero-cost${c.sub ? ' sub' : ''}`} {...line()}>
              <span>{c.label}</span><span className="num"><span><Fig text={formatSignedBps(c.bps)} exact={exactTitle(c.bps, 'bps')} /></span> <span><Fig text={formatUsd(c.usd)} exact={exactTitle(c.usd, 'usd')} /></span></span>
            </p>
          ))}
          <hr {...line()} />
          <p className="fs-hero-total" {...line()}><span className="fs-lab g">Total</span><span className="u">{formatUsd(heroCosts.total.usd)}</span><span className="b">{formatSignedBps(heroCosts.total.bps)}</span></p>
          <p className="fs-hero-note" {...line()}>Fees at the published rate: not independently measured. Demo receipt: NOT SIGNED.</p>
        </article>
        <figcaption className="fs-hero2-cap">
          One demo order from a synthetic trader, measured against real Binance public trades of {DAY}.
          <span className="mt-1 block">bps: hundredths of a percent of the order&apos;s value. Spread paid and impact and timing are the two parts of what the fills cost against the market price.</span>
        </figcaption>
      </figure>
    </section>
  )
}
