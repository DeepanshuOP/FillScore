/**
 * Design v5 step 5 (orders of 2026-11-26): Home. The Ask section is a card with a 16 px title "Ask about your past orders" (no display-size
 * heading, no product name), and the two floating lines (the period and order count, the bps gloss) are gone from the page body: the
 * period line is the page header's sentence, the gloss is the info button of the Total cost tile.
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AskHome } from './AskHome'
import { CostLead } from './CostLead'
import { GradesCard } from './GradesCard'
import { describeHeadline } from './headline'
import { BPS_GLOSS } from './costsView'
import { homeDescription } from './homeCopy'

describe('Ask card', () => {
  const html = renderToStaticMarkup(<AskHome mode="blocked" />)
  it('is a card with a 16 px title and no display-size heading', () => {
    expect(html).toMatch(/<h2[^>]*text-\[16px\][^>]*>Ask about your past orders<\/h2>/)
    expect(html).not.toContain('display-md')
    expect(html).not.toContain('<h1')
    expect(html).not.toContain('Ask FillScore')
  })
  it('keeps the one-sentence intro under the title', () => {
    expect(html).toContain('every figure is placed by code')
  })
})

describe('Home tiles', () => {
  const ordersBody = { available: true, shortfall: { n: 245, unmeasured: 0, totals: { total: { usd: 52.08, bps: 11.7, n: 245 }, fees: { usd: 41.98, bps: 9.3, n: 245 } } } }
  it('the Total cost tile carries the bps gloss as an info button, not as a floating line', () => {
    const html = renderToStaticMarkup(<CostLead headline={null} ordersBody={ordersBody} isDemo />)
    expect(html).toContain('aria-label="About: Total cost"')
    expect(html).not.toContain('data-testid="bps-gloss"')
  })
  it('the gloss text is the shared one', () => {
    expect(BPS_GLOSS).toMatch(/basis point/i)
  })
})

// App polish, 2026-12-23: the total leads, its three parts are the list under it, and the two published grades stand side by side.
describe('Home lead card', () => {
  // the served strip of a demo: total 15.00 = fees 30.00 + unfilled 3.50 + execution -18.50; shares of the positive part 33.50:
  // fees 30 / 33.5 = 0.8955, unfilled 3.5 / 33.5 = 0.1045
  const body = {
    available: true, unfilledCost: { usd: 3.5, count: 1, measured: 1 }, shortfall: { n: 3, unmeasured: 0, totals: { total: { usd: 15, bps: 4.29, n: 3 }, fees: { usd: 30, bps: 8.57, n: 3 } } },
    strip: { totalUsd: 15, segments: [{ key: 'execution', usd: -18.5, share: 0, below: 0.5 }, { key: 'missed', usd: 3.5, share: 0.1045, below: 0 }, { key: 'fees', usd: 30, share: 0.8955, below: 0 }] },
  }
  const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  it('prints the total with its rate and count, then fees, unfilled and execution as served', () => {
    const t = text(<CostLead headline={describeHeadline(body, true)} ordersBody={body} isDemo />)
    expect(t).toMatch(/Total cost \$15\.00 4\.3 bps, 3 orders.*Fees \$30\.00 published rate, not independently measured.*Unfilled orders \(modelled\) \$3\.50 1 order that never filled.*−\$18\.50 not drawn: no positive cost/)
  })
  it('while a new period loads, and when it failed, no figure is on the card', () => {
    for (const p of [{ loading: true }, { failed: true }]) expect(text(<CostLead headline={null} ordersBody={null} isDemo {...p} />)).not.toMatch(/\$|not computed/)
    expect(text(<CostLead headline={null} ordersBody={null} isDemo failed />)).toContain('Try again')
  })
  it('the locked v1 grade stands beside the measured one, and each says what it is (I4)', () => {
    const t = text(<GradesCard grade={{ kind: 'graded', letter: 'A', score: 93.4, scoringVersion: 'v2.3.0' }} band={[92.5, 94.1]} v1={{ grade: 'B', score: 84.80888516669383 }} windowed={false} isDemo stampPeriod="January 2024" />)
    expect(t).toMatch(/Measured grade GRADED A 93\.4 JANUARY 2024.*Score version 2\.3\.0\..*Earlier rule-based grade B 84\.8 of 100 Scoring v1, published and locked\./)
    expect(t).toContain('Two scores that measure different things. Neither replaces the other.')
  })
})

describe('Home header sentence', () => {
  // the period and the order count, from the served figures: "January 2024, 245 orders" (scopeLine), one sentence
  it('names the period and the order count in the header sentence', () => {
    expect(homeDescription('January 2024', 245, false)).toBe('Your account at a glance: January 2024, 245 orders.')
    expect(homeDescription('January 2024', 1, false)).toBe('Your account at a glance: January 2024, 1 order.')
  })
  it('without a measured count it names the period alone, never 0 orders', () => {
    expect(homeDescription('January 2024', null, false)).toBe('Your account at a glance: January 2024.')
    expect(homeDescription(null, null, false)).toBe('Your account at a glance.')
  })
  it('a demo account is a synthetic trader’s, never the reader’s (I5)', () => {
    expect(homeDescription('January 2024', 245, true)).toBe('A synthetic trader’s account at a glance: January 2024, 245 orders.')
    const html = renderToStaticMarkup(<AskHome mode="demo" demoId="demo-moderate" signedIn={false} scope="" />)
    expect(html).toContain('Ask about the synthetic trader’s orders')
    expect(html).not.toMatch(/[Yy]our past orders|Your executions/)
  })
})
