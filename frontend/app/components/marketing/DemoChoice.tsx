'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { apiBase } from '../../lib/apiBase'
import { ValueState } from '../../ui/ValueState'
import { buttonClass } from '../../ui/buttonClass'
import { costParts, describeHeadline, gradeView, totalBpsLabel, type CostPart, type GradeView, type Headline } from '../../dashboard/headline'
import { orderCountsOf, type OrderCounts } from '../../dashboard/ordersTable'
import { DEMO_PROFILES } from '../../utils/demoProfiles'
import { monthLabel } from '../../utils/periodLabel'
import { money } from '../../lib/format'

type Card = { counts: OrderCounts | null; headline: Headline | null; parts: CostPart[] | null; period: string | null; grade: GradeView | null }

const read = (path: string) => fetch(`${apiBase()}${path}`).then(async (r) => ({ status: r.status, body: r.ok ? await r.json() : null }))

/**
 * The demo entry (/demo): the three synthetic traders as three cards. A card carries the trader's name and one-line description, the
 * measured grade, the total cost and the three parts it is made of, the orders, the period, the synthetic line and an Open button that
 * leads to that trader's audit. Every figure is read from the API (the server's values); one that did not load reads "not computed",
 * never zero, and a grade that was not served leaves its place empty. The synthetic line is on every card (invariant I5).
 */
export function DemoChoice() {
  const [data, setData] = useState<Record<string, Card | 'error'>>({})
  useEffect(() => {
    let live = true
    for (const d of DEMO_PROFILES) {
      const q = `?userId=${d.id}`
      Promise.all([read(`/audit/score${q}`), read(`/audit/orders-summary${q}`), read(`/audit/v2${q}`).catch(() => null)]).then(([score, orders, v2]) => {
        const p = (score.body as { period?: { start: string; end: string } } | null)?.period
        if (live) setData((s) => ({ ...s, [d.id]: {
          counts: orderCountsOf(orders.body), headline: describeHeadline(orders.body, true), parts: costParts(orders.body),
          period: p ? monthLabel(p.start, p.end) : null, grade: v2 ? gradeView(v2.status, v2.body) : null,
        } }))
      }).catch(() => { if (live) setData((s) => ({ ...s, [d.id]: 'error' })) })
    }
    return () => { live = false }
  }, [])

  return (
    <ul className="s-traders" data-testid="demo-choice">
      {DEMO_PROFILES.map((d) => {
        const v = data[d.id]
        const loaded = v && v !== 'error' ? v : null
        const total = loaded?.headline ? money(loaded.headline.totalUsd) : null
        const rows: Array<[string, string | null]> = loaded
          ? [['Orders', loaded.counts ? loaded.counts.orders.toLocaleString('en-US') : null], ['Period', loaded.period]]
          : []
        return (
          <li key={d.id}>
            <article className="s-cell s-trader">
              <header>
                <h2>{d.archetype}</h2>
                <p>{d.tagline}</p>
                {loaded?.grade?.kind === 'graded' ? <span className="s-ledger-letter" role="img" aria-label={`Measured grade ${loaded.grade.letter}`}>{loaded.grade.letter}</span> : null}
              </header>
              <div className="s-trader-figures">
                {v === 'error' ? <ValueState state="not-computed" label="This trader's figures" reason="The demo audit could not be loaded." size="cell" />
                  : loaded ? (
                    <>
                      <p className="s-trader-total"><span>Total cost</span><b>{total ?? 'not computed'}</b>
                        <span data-testid="demo-total-bps">{loaded.headline ? `${totalBpsLabel(loaded.headline)} of the value ordered` : 'not computed'}</span></p>
                      {loaded.parts ? <div className="s-strip" aria-hidden="true">{loaded.parts.filter((p) => p.share > 0).map((p) => <i key={p.key} className={`s-k-${p.key}`} style={{ width: `${(p.share * 100).toFixed(2)}%` }} />)}</div> : null}
                      <dl className="s-parts">
                        {loaded.parts?.map((p) => (
                          <div key={p.key}><dt><i className={p.share > 0 ? `s-k-${p.key}` : 's-hollow'} aria-hidden="true" />{p.label}</dt><dd>{money(p.usd)}</dd></div>
                        ))}
                        {rows.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val ?? 'not computed'}</dd></div>)}
                      </dl>
                    </>
                  ) : <p className="s-trader-wait" role="status">Loading the figures.</p>}
              </div>
              <footer>
                <p>Synthetic trader, real Binance prices. Read-only.</p>
                <Link href={`/app?userId=${d.id}`} className={buttonClass('primary', 'md', 'h-11 w-full no-underline')} data-testid={`demo-slip-${d.id}`}>Open</Link>
              </footer>
            </article>
          </li>
        )
      })}
    </ul>
  )
}
