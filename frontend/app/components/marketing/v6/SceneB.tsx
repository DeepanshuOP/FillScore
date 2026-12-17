'use client'

import Link from 'next/link'
import { useRef } from 'react'
import '../../../design-lab/v6/v6.css'
import './b.css'
import { useDemoCards } from '../../../design-lab/v6/useDemoCards'
import { useHomeData } from '../../../design-lab/v6/useHomeData'
import { ChartCard, ProvenanceBanner, Tiles, TermsCard, TopCard, WaitState } from '../../../design-lab/v6/HomeScreen'
import { DemoCards, ThemeToggle } from './shared'
import { useV6Motion } from './useV6Motion'

const VIEWS = [
  ['Cost per day', 'The total cost of the orders placed each day, from the server.'],
  ['Costliest orders', 'The six orders with the highest cost, paid or modelled.'],
  ['Where the cost came from', 'Spread, impact, fees and unfilled orders, each with its source.'],
] as const

/**
 * Direction B "Instrument": the product is the page. Cool neutral ground, Geist at a light weight for the headline, one blue accent.
 * Motion model "depth": the Home preview rises and settles; a pinned window swaps between three audit views as the page scrolls (only
 * opacity and a 24 px rise, scrubbed); at the end the window recedes (scale 0.94, fade) as the demo cards come in. Pin and scrub run on
 * desktop widths only; on a phone and with reduced motion the three views simply stack.
 */
export function SceneB({ theme }: { theme: 'light' | 'dark' }) {
  const root = useRef<HTMLDivElement>(null)
  const cards = useDemoCards()
  const { phase, view, retry } = useHomeData('demo-moderate')

  useV6Motion(root, ({ gsap, lines, reveal }) => {
    const el = root.current!
    el.querySelectorAll('[data-split]').forEach((n) => lines(n, { trigger: n.hasAttribute('data-scroll'), delay: 0.1 }))
    gsap.from('.b-hero__window', { opacity: 0, y: 40, duration: 0.9, ease: 'expo.out', delay: 0.3 })
    reveal(el.querySelectorAll('.b-reveal'))
    const mm = gsap.matchMedia()
    mm.add('(min-width: 900px)', () => {
      const panels = gsap.utils.toArray<HTMLElement>('.b-panel')
      if (panels.length !== 3) return
      gsap.set(panels.slice(1), { opacity: 0, y: 24 })
      const tl = gsap.timeline({ scrollTrigger: { trigger: '.b-pin', start: 'top top', end: '+=260%', pin: true, scrub: 0.4,
        onUpdate: (self) => { el.dataset.step = String(Math.min(2, Math.floor(self.progress * 3))) } } })
      tl.to(panels[0], { opacity: 0, y: -24, duration: 0.5 }, 1)
        .to(panels[1], { opacity: 1, y: 0, duration: 0.5 }, 1)
        .to(panels[1], { opacity: 0, y: -24, duration: 0.5 }, 2.2)
        .to(panels[2], { opacity: 1, y: 0, duration: 0.5 }, 2.2)
        .to('.b-pin__window', { scale: 0.94, opacity: 0, duration: 0.6 }, 3.6)
    })
  }, { lenis: true })

  return (
    <div ref={root} className="v6 v6b" data-theme={theme} data-step="0" data-testid="v6-scene-b">
      <a className="v6-skip" href="#b-main">Skip to content</a>
      <header className="b-nav">
        <Link href="/design-lab/v6/b" className="b-logo">FillScore</Link>
        <nav aria-label="Direction B">
          <Link className="v6-btn" href="/design-lab/v6/b/app">App Home</Link>
          <Link className="v6-btn" href="/design-lab/v6">All directions</Link>
          <ThemeToggle theme={theme} p="b" />
        </nav>
      </header>

      <main id="b-main">
        <section className="b-hero" aria-labelledby="b-h1">
          <div className="b-hero__text">
            <h1 id="b-h1" className="b-display" data-split>What every fill cost, written down.</h1>
            <p className="b-lead">FillScore holds each order against Binance public trades and records the result. Every figure shows its source.</p>
            <div className="b-actions">
              <Link className="v6-btn v6-btn--primary" href="#demos">Open a finished audit</Link>
              <Link className="v6-btn" href="/design-lab/v6/b/app">See the Home screen</Link>
            </div>
          </div>
          <div className="b-hero__window b-window" aria-label="Preview of the Home screen, demo account" data-testid="v6-hero-window">
            <div className="b-window__bar"><span>Home</span><span>Demo: Mixed orders, mixed hours</span></div>
            <div className="b-window__body">
              <ProvenanceBanner />
              {view ? <Tiles view={view} /> : <WaitState phase={phase} retry={retry} />}
            </div>
          </div>
        </section>

        <section className="b-pin" aria-label="Three audit views">
          <div className="b-pin__inner">
            <div className="b-pin__text">
              <h2 className="b-h2" data-split data-scroll>One audit, three views.</h2>
              <ol className="b-steps">
                {VIEWS.map(([h, p], i) => (
                  <li key={h} className="b-step" data-i={i}><h3>{h}</h3><p>{p}</p></li>
                ))}
              </ol>
            </div>
            <div className="b-pin__window b-window" data-testid="v6-pin-window">
              <div className="b-window__bar"><span>Home</span><span>Demo: Mixed orders, mixed hours</span></div>
              {/* the three panels always exist (the pin is built once, on mount); the box keeps its height while the data is on the way */}
              <div className="b-panels">
                <div className="b-panel">{view ? <ChartCard view={view} id="b-p1" /> : <WaitState phase={phase} retry={retry} />}</div>
                <div className="b-panel">{view ? <TopCard view={view} id="b-p2" /> : null}</div>
                <div className="b-panel">{view ? <TermsCard view={view} id="b-p3" /> : null}</div>
              </div>
            </div>
          </div>
        </section>

        <section id="demos" className="b-s3" aria-labelledby="b-h3">
          <h2 id="b-h3" className="b-h2 b-reveal">Open a finished audit.</h2>
          <p className="b-lead b-reveal">Three demo traders, January 2024. The traders are synthetic; the prices are real.</p>
          <DemoCards cards={cards} p="b" />
        </section>
      </main>
      <footer className="b-foot"><p>FillScore audits the past. It does not predict or advise.</p></footer>
    </div>
  )
}
