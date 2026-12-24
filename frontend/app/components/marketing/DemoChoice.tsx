'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { apiBase } from '../../lib/apiBase'
import { ValueState } from '../../ui/ValueState'
import { buttonClass } from '../../ui/buttonClass'
import { totalBpsLabel } from '../../dashboard/headline'
import { DEMO_PROFILES } from '../../utils/demoProfiles'
import { money } from '../../lib/format'
import { demoCard, demoCardPaths, type DemoCard } from './demoCard'
import { GradePair } from './GradePair'

const read = (path: string) => fetch(`${apiBase()}${path}`).then(async (r) => ({ status: r.status, body: r.ok ? await r.json() : null }))

/**
 * The demo entry (/demo): the three synthetic traders as three cards. A card carries the trader's name and one-line description, the
 * measured score beside the earlier rule-based grade, the total cost and the three parts it is made of, the orders, the period, the
 * synthetic line and an Open button that leads to that trader's audit. Every figure is the API's own, sent with the page from the stored
 * demo answers (`initial`) or, where those are off, read by the browser; one that was not served reads "not computed", never zero. The
 * synthetic line is on every card (invariant I5).
 */
export function DemoChoice({ initial }: { initial?: Record<string, DemoCard> | null } = {}) {
  const [data, setData] = useState<Record<string, DemoCard | 'error'>>(initial ?? {})
  useEffect(() => {
    if (initial) return          // the figures came with the page
    let live = true
    for (const d of DEMO_PROFILES) {
      const [score, orders, v2] = demoCardPaths(d.id)
      Promise.all([read(score), read(orders), read(v2).catch(() => null)])
        .then(([s1, o, g]) => { if (live) setData((s) => ({ ...s, [d.id]: demoCard(s1.body, o.body, g) })) })
        .catch(() => { if (live) setData((s) => ({ ...s, [d.id]: 'error' })) })
    }
    return () => { live = false }
  }, [initial])

  return (
    <ul className="s-traders" data-testid="demo-choice">
      {DEMO_PROFILES.map((d) => {
        const v = data[d.id]
        const loaded = v && v !== 'error' ? v : null
        const graded = loaded?.grade?.kind === 'graded' ? loaded.grade : null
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
              </header>
              <div className="s-trader-figures">
                {v === 'error' ? <ValueState state="not-computed" label="This trader's figures" reason="The demo audit could not be loaded." size="cell" />
                  : loaded ? (
                    <>
                      <GradePair version={graded?.scoringVersion ?? ''} earlier={loaded.v1?.earlier ?? false}
                        measured={graded ? { letter: graded.letter, score: graded.score.toFixed(1) } : null}
                        v1={loaded.v1 ? { letter: loaded.v1.letter, score: loaded.v1.score.toFixed(1) } : null} />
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
