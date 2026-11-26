/**
 * Design v5 step 5 (orders of 2026-11-26): Home. The Ask section is a card with a 16 px title "Ask about your past orders" (no display-size
 * heading, no product name), and the two floating lines (the period and order count, the bps gloss) are gone from the page body: the
 * period line is the page header's sentence, the gloss is the info button of the Total cost tile.
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AskHome } from './AskHome'
import { KpiTiles } from './KpiTiles'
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
    const html = renderToStaticMarkup(<KpiTiles headline={null} ordersBody={ordersBody} grade={null} band={null} />)
    expect(html).toContain('aria-label="About: Total cost"')
    expect(html).not.toContain('data-testid="bps-gloss"')
  })
  it('the gloss text is the shared one', () => {
    expect(BPS_GLOSS).toMatch(/basis point/i)
  })
})

describe('Home header sentence', () => {
  // the period and the order count, from the served figures: "January 2024, 245 orders" (scopeLine), one sentence
  it('names the period and the order count in the header sentence', () => {
    expect(homeDescription('January 2024', 245)).toBe('Your account at a glance: January 2024, 245 orders.')
    expect(homeDescription('January 2024', 1)).toBe('Your account at a glance: January 2024, 1 order.')
  })
  it('without a measured count it names the period alone, never 0 orders', () => {
    expect(homeDescription('January 2024', null)).toBe('Your account at a glance: January 2024.')
    expect(homeDescription(null, null)).toBe('Your account at a glance.')
  })
})
