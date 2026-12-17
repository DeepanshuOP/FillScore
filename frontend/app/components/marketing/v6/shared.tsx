'use client'

import Link from 'next/link'
import type { CardState } from '../../../design-lab/v6/useDemoCards'
import { SAVED_AT } from '../../../design-lab/v6/savedCopy'
import { totalBpsLabel } from '../../../dashboard/headline'
import { formatScore, formatUsd } from '../../../ui/format'

export const WAKING_TEXT = 'The server is starting (free tier, up to a minute). Figures appear when it answers.'

/** The words under a card for each phase of the loading rule (DIRECTION.md 5.3). null when the card is live. */
export function statusText(c: Pick<CardState, 'phase' | 'saved'>): string | null {
  switch (c.phase) {
    case 'loading': return 'Reading the audit.'
    case 'waking': return WAKING_TEXT
    case 'saved-copy': return `Stored copy of ${SAVED_AT}. Live figures have not arrived yet.`
    case 'not-loaded': return c.saved ? `Stored copy of ${SAVED_AT}. Live figures could not be loaded.` : 'Not loaded: the service did not answer.'
    default: return null
  }
}

export function gradeParts(c: Pick<CardState, 'data'>): { letter: string; score: string; version: string } | null {
  const g = c.data?.grade
  return g && g.kind === 'graded' ? { letter: g.letter, score: formatScore(g.score), version: g.scoringVersion } : null
}

export function totalParts(c: Pick<CardState, 'data'>): { usd: string; bps: string | null; orders: number } | null {
  const h = c.data?.headline
  return h ? { usd: formatUsd(h.totalUsd), bps: totalBpsLabel(h), orders: h.orders } : null
}

/**
 * The three demo cards, in the markup every direction styles by its own prefix (`a`, `b`, `c`). The card keeps one box in every phase
 * (the grade and total blocks have a fixed minimum height), so nothing shifts when the answer arrives. The grade and total are served
 * values; the saved copy is printed only with its label; the card itself links to the audit in the app.
 */
export function DemoCards({ cards, p }: { cards: CardState[]; p: 'a' | 'b' | 'c' }) {
  return (
    <ul className={`${p}-cards`} data-testid="v6-cards">
      {cards.map((c) => {
        const g = gradeParts(c)
        const t = totalParts(c)
        const note = statusText(c)
        return (
          <li key={c.id} className={`${p}-card`} data-phase={c.phase} data-testid={`v6-card-${c.id}`}>
            <h3 className={`${p}-card__name`}>{c.name}</h3>
            <p className={`${p}-card__prov`}>Synthetic trader, real Binance prices</p>
            <div className={`${p}-card__grade`}>
              {g ? (<><span className={`${p}-card__letter`} data-testid="v6-letter">{g.letter}</span><span className={`${p}-card__score`}>{g.score} of 100</span></>)
                : <span className={`${p}-card__skel`} aria-hidden="true" />}
            </div>
            <div className={`${p}-card__total`}>
              {t ? (<><span className={`${p}-card__usd`}>{t.usd}</span><span className={`${p}-card__bps`}>{[t.bps, `${t.orders} orders`].filter(Boolean).join(', ')}</span></>)
                : <span className={`${p}-card__skel ${p}-card__skel--short`} aria-hidden="true" />}
            </div>
            <p className={`${p}-card__src`}>{g ? `Scoring ${g.version}, January 2024. Measured` : 'Not yet measured on this page'}{c.saved ? ', stored copy' : ''}.</p>
            <div className={`${p}-card__state`} role="status" data-testid="v6-card-state">
              {note ? <p>{note}</p> : null}
              {c.phase === 'saved-copy' || c.phase === 'not-loaded' ? <button type="button" className="v6-btn" onClick={c.retry}>Retry</button> : null}
            </div>
            <Link className={`${p}-card__link v6-btn`} href={`/app?userId=${c.id}`}>Open this audit<span className="sr-only">, {c.name}</span></Link>
          </li>
        )
      })}
    </ul>
  )
}

export function ThemeToggle({ theme, p }: { theme: 'light' | 'dark'; p: string }) {
  const next = theme === 'dark' ? 'light' : 'dark'
  return <Link className={`${p}-theme v6-btn`} href={`?theme=${next}`} replace scroll={false} data-testid="v6-theme">{theme === 'dark' ? 'Light' : 'Dark'}</Link>
}
