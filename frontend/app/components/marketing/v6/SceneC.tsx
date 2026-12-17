'use client'

import Link from 'next/link'
import { useRef } from 'react'
import '../../../design-lab/v6/v6.css'
import './c.css'
import { useDemoCards } from '../../../design-lab/v6/useDemoCards'
import { DemoCards, ThemeToggle, gradeParts, statusText, totalParts } from './shared'
import { useV6Motion } from './useV6Motion'

const FACTS = [
  ['Public trades', 'Every order is held against the Binance trades of the same seconds.'],
  ['Dollars and basis points', 'Spread, impact, fees and what an unfilled order left behind (modelled, not paid).'],
  ['A version on every grade', 'The grade names the scoring version. A published grade never changes silently.'],
] as const

/**
 * Direction C "Plate": monumental type on an ink ground. Cabinet Grotesk 900 at poster scale, one cream ink, one signal red used only for
 * the cost. Motion model "plate": the headline words rise from masks, the giant grade letter is the hero object (printed from the served
 * grade, never counted up), and a scrubbed clip-path inverts the ground from ink to paper between the hero and the next section. Hero
 * text is server-rendered; the grade letter appears when the API answers, in a reserved box, so nothing shifts.
 */
export function SceneC({ theme }: { theme: 'light' | 'dark' }) {
  const root = useRef<HTMLDivElement>(null)
  const cards = useDemoCards()
  const hero = cards.find((c) => c.id === 'demo-moderate')!
  const g = gradeParts(hero)
  const t = totalParts(hero)
  const note = statusText(hero)

  useV6Motion(root, ({ gsap, lines, reveal }) => {
    const el = root.current!
    el.querySelectorAll('[data-split]').forEach((n) => lines(n, { trigger: n.hasAttribute('data-scroll'), delay: 0.05 }))
    reveal(el.querySelectorAll('.c-fact'))
    // the ground inverts: a paper plate grows from a thin strip to the full section under the hero, scrubbed to the scroll
    gsap.fromTo('.c-plate', { clipPath: 'inset(18% 6% 0% 6% round 28px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none',
      scrollTrigger: { trigger: '.c-s2', start: 'top 90%', end: 'top 20%', scrub: true } })
  }, { lenis: true })

  return (
    <div ref={root} className="v6 v6c" data-theme={theme} data-testid="v6-scene-c">
      <a className="v6-skip" href="#c-main">Skip to content</a>
      <header className="c-nav">
        <Link href="/design-lab/v6/c" className="c-logo">FILLSCORE</Link>
        <nav aria-label="Direction C">
          <Link className="v6-btn" href="/design-lab/v6/c/app">App Home</Link>
          <Link className="v6-btn" href="/design-lab/v6">All directions</Link>
          <ThemeToggle theme={theme} p="c" />
        </nav>
      </header>

      <main id="c-main">
        <section className="c-hero" aria-labelledby="c-h1">
          <h1 id="c-h1" className="c-display" data-split>Audit the fill. Not the future.</h1>
          <div className="c-hero__row">
            <div className="c-hero__copy">
              <p className="c-lead">FillScore holds past orders against Binance public trades and writes down what each one cost. It never predicts and never advises.</p>
              <div className="c-actions">
                <Link className="v6-btn v6-btn--primary" href="#demos">Open a finished audit</Link>
                <Link className="v6-btn" href="#how">What it records</Link>
              </div>
            </div>
            <div className="c-gradebox" data-testid="v6-hero-grade" data-phase={hero.phase} aria-label="Execution grade of the demo account Mixed orders, mixed hours">
              <span className="c-gradebox__letter" aria-hidden={g ? undefined : 'true'}>{g ? g.letter : <i className="c-gradebox__skel" aria-hidden="true" />}</span>
              <div className="c-gradebox__meta">
                <p className="c-gradebox__score">{g ? `${g.score} of 100` : 'Not yet measured'}</p>
                <p className="c-gradebox__cost">{t ? `${t.usd} over ${t.orders} orders${t.bps ? `, ${t.bps}` : ''}` : ' '}</p>
                <p className="c-gradebox__src">Demo: synthetic trader, real Binance prices.{g ? ` Scoring ${g.version}, January 2024.` : ''}{hero.saved ? ' Stored copy.' : ''}</p>
                <p className="c-gradebox__state" role="status">{note ?? ''}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="c-s2" aria-labelledby="c-h2">
          <div className="c-plate" aria-hidden="true" />
          <div className="c-s2__in">
            <h2 id="c-h2" className="c-h2" data-split data-scroll>What it records.</h2>
            <ol className="c-facts">
              {FACTS.map(([h, p], i) => (
                <li key={h} className="c-fact"><span className="c-fact__n" aria-hidden="true">0{i + 1}</span><h3>{h}</h3><p>{p}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section id="demos" className="c-s3" aria-labelledby="c-h3">
          <h2 id="c-h3" className="c-h2" data-split data-scroll>Open a finished audit.</h2>
          <p className="c-lead">Three demo traders, January 2024. The traders are synthetic; the prices are real.</p>
          <DemoCards cards={cards} p="c" />
        </section>
      </main>
      <footer className="c-foot"><p>FillScore audits the past. It does not predict or advise.</p></footer>
    </div>
  )
}
