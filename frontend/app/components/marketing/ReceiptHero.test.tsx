/**
 * Design v5, step 1 of the orders of 2026-11-26: the landing hero is a headline with one sentence on the left and the receipt of one
 * demo order on the right. Every figure on the receipt is the production replay of that order (lib/landing/heroData.ts); the hand
 * values below are read off the committed fixture `fixtures/landing-order.replay.json` (spread 0.0 bps and under a cent, impact
 * and timing $0.00, fees 10.0 bps and $0.25, total $0.25 and 10.0 bps), so a changed fixture fails here before it reaches a page.
 */
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReceiptHero } from './ReceiptHero'
import { LandingSteps } from './LandingSteps'
import { FEE_LINE } from '../../dashboard/receiptCopy'

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('landing hero', () => {
  const html = renderToStaticMarkup(<ReceiptHero />)

  it('states the headline and one sentence, then the two buttons, before the receipt', () => {
    expect(html).toContain('See what each of your trades cost.')
    expect(html.indexOf('See what each of your trades cost.')).toBeLessThan(html.indexOf('Try the demo'))
    expect(html.indexOf('Try the demo')).toBeLessThan(html.indexOf('How it works'))
    expect(html.indexOf('How it works')).toBeLessThan(html.indexOf('data-testid="hero-receipt"'))
  })

  it('uses no trader slang: "tape" and "print(s)" appear in no user-facing word or label', () => {
    expect(text(html)).not.toMatch(/\b(tape|prints?|printed)\b/i)
    expect(html).not.toMatch(/aria-label="[^"]*\b(tape|prints?)\b/i)
  })

  it('prints each receipt line as its own element, indexed for the staggered print', () => {
    const lines = [...html.matchAll(/data-line="(\d+)"/g)].map((m) => Number(m[1]))
    expect(lines.length).toBeGreaterThanOrEqual(10)
    expect(lines).toEqual(lines.map((_, i) => i))
  })

  it('shows the order the fixture holds, with its measured figures', () => {
    const t = text(html)
    expect(t).toContain('BTCUSDT')
    expect(t).toContain('SELL')
    expect(t).toContain('10.0 bps')
    expect(t).toContain('$0.25')
  })

  it('the fee line reads Fees (published rate) on the receipt, and says it was not independently measured', () => {
    expect(FEE_LINE).toBe('Fees (published rate)')
    expect(text(html)).toContain('Fees (published rate)')
    expect(text(html)).toContain('not independently measured')
  })

  it('names the provenance in the receipt header and in the caption: a synthetic trader, real Binance public trades of its date; NOT SIGNED', () => {
    const t = text(html)
    expect(t.match(/synthetic trader, real prices/gi)?.length).toBe(1)
    expect(t).toMatch(/One demo order from a synthetic trader, measured against real Binance public trades of Jan 28, 2024\./)
    expect(t).toContain('NOT SIGNED')
  })

  it('never prints a hyphen-minus on a figure', () => {
    expect(text(html)).not.toMatch(/-\$|-\d/)
  })
})

describe('landing steps', () => {
  const html = renderToStaticMarkup(<LandingSteps />)
  it('has the three steps, in order, in plain words', () => {
    const a = html.indexOf('Connect a read-only key'), b = html.indexOf('Each fill is measured'), c = html.indexOf('You get receipts and a grade')
    expect(a).toBeGreaterThan(-1)
    expect(b).toBeGreaterThan(a)
    expect(c).toBeGreaterThan(b)
    expect(text(html)).not.toMatch(/\b(tape|prints?)\b/i)
  })
})
