'use client'

import Link from 'next/link'
import { useRef } from 'react'
import '../../../design-lab/v6/v6.css'
import './a.css'
import { useDemoCards } from '../../../design-lab/v6/useDemoCards'
import { DemoCards, ThemeToggle, gradeParts, statusText, totalParts } from './shared'
import { useV6Motion } from './useV6Motion'

const STEPS = [
  ['Held against public trades.', 'Each order is compared with the Binance public trades of the same seconds.'],
  ['Written down in dollars.', 'The cost of each order is stored in dollars and basis points: spread, impact, fees, and what an unfilled order left behind (modelled, not paid).'],
  ['Stamped with its version.', 'The grade names the scoring version that produced it. A published grade never changes silently.'],
] as const

/**
 * Direction A "Ledger" (docs/design/v6/DIRECTIONS.md): the paper-and-ink brand evolved. Warm paper ground, Instrument Serif headlines,
 * Geist for text, Departure Mono on the receipt, one orange pen accent. Motion model "printing": the headline rises from a mask,
 * the receipt prints in from the top, the steps reveal once, and a torn strip slides up (scrubbed) into the demo section.
 */
export function SceneA({ theme }: { theme: 'light' | 'dark' }) {
  const root = useRef<HTMLDivElement>(null)
  const cards = useDemoCards()
  const hero = cards.find((c) => c.id === 'demo-moderate')!
  const g = gradeParts(hero)
  const t = totalParts(hero)
  const note = statusText(hero)

  useV6Motion(root, ({ gsap, lines, reveal }) => {
    root.current?.querySelectorAll('[data-split]').forEach((el) => lines(el, { trigger: el.hasAttribute('data-scroll'), delay: 0.1 }))
    gsap.fromTo('.a-receipt__paper', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 1.1, ease: 'power2.out', delay: 0.4 })
    reveal(root.current!.querySelectorAll('.a-step'))
    gsap.fromTo('.a-tear', { yPercent: 70 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.a-s2', start: 'bottom 95%', end: 'bottom 35%', scrub: true } })
  }, { lenis: true })

  return (
    <div ref={root} className="v6 v6a" data-theme={theme} data-testid="v6-scene-a">
      <a className="v6-skip" href="#a-main">Skip to content</a>
      <header className="a-nav">
        <Link href="/design-lab/v6/a" className="a-logo">FillScore<span aria-hidden="true">.</span></Link>
        <nav aria-label="Direction A">
          <Link className="v6-btn" href="/design-lab/v6/a/app">App Home</Link>
          <Link className="v6-btn" href="/design-lab/v6">All directions</Link>
          <ThemeToggle theme={theme} p="a" />
        </nav>
      </header>

      <main id="a-main">
        <section className="a-hero" aria-labelledby="a-h1">
          <div className="a-hero__text">
            <h1 id="a-h1" className="a-display" data-split>Every fill, held against the market of that second.</h1>
            <p className="a-lead">FillScore audits past execution against public trades and writes down what each order cost. It never predicts and never advises.</p>
            <div className="a-actions">
              <Link className="v6-btn v6-btn--primary" href="#demos">Open a finished audit</Link>
              <Link className="v6-btn" href="#how">How a fill is read</Link>
            </div>
          </div>
          <div className="a-receipt" aria-label="A receipt of the demo account Mixed orders, mixed hours" data-testid="v6-hero-receipt" data-phase={hero.phase}>
            <div className="a-receipt__paper">
              <p className="a-receipt__title">Mixed orders, mixed hours</p>
              <p className="a-receipt__prov">Synthetic trader, real Binance prices</p>
              <dl>
                <div className="a-rline"><dt>Orders</dt><dd>{t ? t.orders : <i className="a-receipt__skel" aria-hidden="true" />}</dd></div>
                <div className="a-rline"><dt>Total cost</dt><dd>{t ? t.usd : <i className="a-receipt__skel" aria-hidden="true" />}</dd></div>
                <div className="a-rline"><dt>Cost in bps</dt><dd>{t?.bps ?? <i className="a-receipt__skel" aria-hidden="true" />}</dd></div>
                <div className="a-rline"><dt>Execution grade</dt><dd>{g ? `${g.letter} ${g.score}` : <i className="a-receipt__skel" aria-hidden="true" />}</dd></div>
              </dl>
              <p className="a-receipt__foot">{g ? `Scoring ${g.version}, January 2024. Not signed.` : 'Not yet measured on this page.'}{hero.saved ? ' Stored copy.' : ''}</p>
              <p className="a-receipt__state" role="status">{note ?? ''}</p>
            </div>
          </div>
        </section>

        <section id="how" className="a-s2" aria-labelledby="a-h2">
          <h2 id="a-h2" className="a-h2" data-split data-scroll>How a fill is read.</h2>
          <ol className="a-steps">
            {STEPS.map(([h, p], i) => (
              <li key={h} className="a-step"><span className="a-step__n" aria-hidden="true">{i + 1}</span><h3>{h}</h3><p>{p}</p></li>
            ))}
          </ol>
        </section>

        <div className="a-tear" aria-hidden="true" />

        <section id="demos" className="a-s3" aria-labelledby="a-h3">
          <h2 id="a-h3" className="a-h2" data-split data-scroll>Open a finished audit.</h2>
          <p className="a-lead">Three demo traders, January 2024. The traders are synthetic; the prices are real.</p>
          <DemoCards cards={cards} p="a" />
        </section>
      </main>
      <footer className="a-foot"><p>FillScore audits the past. It does not predict or advise.</p></footer>
    </div>
  )
}
