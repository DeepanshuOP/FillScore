import Link from 'next/link'
import { CodeCard, type CodeTab } from '../../ui/v8/CodeCard'
import { Button } from '../../ui/v8/Button'
import data from '../../lib/home/home-data.json'
import { GradePair } from '../marketing/GradePair'
import { AskDemo } from './AskDemo'
import { DayChart } from './DayChart'
import { HashPanel } from './HashPanel'

const app = (path: string, extra = '') => `${path}?userId=${data.account}${extra}`

/** Four working pieces of the product on one demo account. Every figure is text from home-data.json, cut from the offline demo build. */
export function Bento() {
  const costliest = data.days.reduce((m, d, i) => ((d.usd ?? 0) > (data.days[m].usd ?? 0) ? i : m), 0)
  return (
    <section className="s-sec" aria-labelledby="account-title">
      <h2 id="account-title" className="s-h2 s-h2-wide">One month, {data.total.orders} orders, {data.total.usd}. <span>An account is read the same way as a single fill.</span></h2>
      <div className="s-bento">
        <article className="s-cell s-w7">
          <div className="s-cell-text"><h3>What each day cost</h3><p>Fees, unfilled orders and execution, added up for each UTC day.</p></div>
          <div className="s-cell-body"><DayChart days={data.days} start={costliest} /></div>
        </article>
        <article className="s-cell s-w5">
          <div className="s-cell-text"><h3>Where the cost came from</h3><p>Three parts that add up to {data.total.usd}, or {data.total.bps} of the value ordered.</p></div>
          <div className="s-cell-body">
            <div className="s-strip" aria-hidden="true">{data.parts.filter((p) => p.drawn).map((p) => <i key={p.key} className={`s-k-${p.key}`} style={{ width: p.width }} />)}</div>
            <dl className="s-parts">
              {data.parts.map((p) => <div key={p.key}><dt><i className={p.drawn ? `s-k-${p.key}` : 's-hollow'} aria-hidden="true" />{p.label}{p.key === 'fees' ? ', at the published rate' : p.key === 'missed' ? ', modelled' : ''}</dt><dd>{p.amount}</dd></div>)}
            </dl>
          </div>
        </article>
        <article className="s-cell s-w5">
          <div className="s-cell-text"><h3>The orders worth a second look</h3><p>Fixed rules read all {data.flagged.checked} orders. These were set aside for review.</p></div>
          <div className="s-cell-body">
            <ul className="s-flags">
              {data.flagged.items.map((f) => (
                <li key={f.orderId}><Link href={app('/app/orders', `&order=${f.orderId}`)}><b>{f.symbol}</b><b>{f.usd}</b><small>{f.finding}</small></Link></li>
              ))}
            </ul>
          </div>
        </article>
        <article className="s-cell s-w7">
          <div className="s-cell-text"><h3>Ask about what already happened</h3><p>A model chooses which finding answers the question. It cannot write a figure: code places each one.</p></div>
          <div className="s-cell-body"><AskDemo runs={data.ask} /></div>
        </article>
      </div>
      <p className="s-note">Synthetic trader, real Binance prices of January 2024. Unfilled orders were never paid: their cost is modelled. <Link href={app('/app')}>Open this account</Link></p>
    </section>
  )
}

export function Evidence() {
  return (
    <section className="s-sec" aria-labelledby="evidence-title">
      <h2 id="evidence-title" className="s-h2 s-h2-wide">Change one digit and it shows. <span>Reports are hashed and signed, so an edited figure cannot pass as a measured one.</span></h2>
      <HashPanel record={data.record} />
      <p className="s-note">Press a digit above. The hash is made in your browser from the record of the fill in the first section. A real report adds an Ed25519 signature over its files. <Link href="/verify">Check a signed report</Link></p>
    </section>
  )
}

const TOOLS: ReadonlyArray<readonly [string, string]> = [
  ['fillscore_score', 'The measured grade, its range and its version'],
  ['fillscore_orders_summary', 'How the orders ended and what they cost'],
  ['fillscore_exceptions', 'The orders the fixed rules set aside'],
  ['fillscore_order_replay', 'One order against the prints around it'],
  ['fillscore_rankings', 'Cost by symbol or by hour'],
  ['fillscore_venue_comparison', 'The same fills against other venues’ prints'],
  ['fillscore_coverage', 'What the stored fills cover, and what was not measured'],
]

export function Agents({ tabs }: { tabs: CodeTab[] }) {
  return (
    <section className="s-sec" aria-labelledby="agents-title">
      <h2 id="agents-title" className="s-h2 s-h2-wide">Read it yourself, or have an agent read it. <span>Either way the key can only read.</span></h2>
      <div className="s-two">
        <div>
          <ul className="s-tools" aria-label="The seven tools of the MCP server">
            {TOOLS.map(([name, what]) => <li key={name}><code>{name}</code><span>{what}</span></li>)}
          </ul>
          <p className="s-note"><Link href="/docs/mcp">Connect the MCP server</Link>, or <Link href="/docs/api">read the API reference</Link>.</p>
        </div>
        <CodeCard label="Read an order summary" tabs={tabs} />
      </div>
    </section>
  )
}

const LO = 90, HI = 100   // the drawn part of the 0 to 100 scale
const place = (v: number) => `${((v - LO) / (HI - LO)) * 100}%`

/** The three demo accounts as one ledger: the measured score with its range on a shared 90 to 100 scale, the earlier grade, the cost, and a way in. */
export function Traders() {
  return (
    <section className="s-sec" aria-labelledby="demos-title">
      <h2 id="demos-title" className="s-h2">Open a finished audit. <span>No account needed.</span></h2>
      <ul className="s-ledger">
        {data.traders.map((t) => (
          <li key={t.id}>
            <Link href={`/app?userId=${t.id}`}>
              <div><h3>{t.name}</h3><p>{t.tagline}</p></div>
              <GradePair version={t.version} earlier={t.v1.earlier} measured={{ letter: t.letter, score: t.score.text }} v1={{ letter: t.v1.letter, score: t.v1.text }}>
                Range {t.low.text} to {t.high.text}
                <span className="s-range-track" aria-hidden="true"><i style={{ left: place(t.low.value), width: `${((t.high.value - t.low.value) / (HI - LO)) * 100}%` }} /><u style={{ left: place(t.score.value) }} /></span>
              </GradePair>
              <div className="s-ledger-cost"><b>{t.usd}</b><span>{t.bps}, {t.orders} orders</span></div>
              <span className="s-ledger-open">Open</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="s-note">Three synthetic traders on real Binance prices of January 2024. The two grades measure different things: the measured score (scoring 2.3.0) reads each fill against the market around it, and the rule-based grade (scoring v1) was published for the trades these accounts had before. The bars show 90 to 100 of the scale.</p>
    </section>
  )
}

export function Closing() {
  return (
    <section className="s-sec s-close" aria-labelledby="close-title">
      <h2 id="close-title" className="v8-display">See what your fills cost.</h2>
      <p className="v8-lead">Connect Binance with a key that can only read. Keys that can trade or withdraw are refused.</p>
      <div className="v8-hero-actions">
        <Button href="/signup" size="lg">Create an account</Button>
        <Button href="/demo" variant="secondary" size="lg">Try the demo</Button>
      </div>
    </section>
  )
}
