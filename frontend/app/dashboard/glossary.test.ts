/**
 * Deepanshu's decision (c), orders of 2026-11-26 (step 7): short glosses for "Spread paid", "Impact and timing", "maker share" and "arrival",
 * printed in the receipt's Notes and shown as info tooltips; the receipt's fills section is headed "Fills (UTC)". The glosses restate what the
 * measurement code computes (ml-service/measure/orders.py: spread = side x (fill price - mid at the fill) x qty; impact and timing =
 * side x (mid at the fill - arrival mid) x qty; both as bps of the order's value at the arrival mid) and say nothing causal or advisory.
 */
import { describe, expect, it } from 'vitest'
import { findAdviceTerms } from '../../../backend/src/constants/adviceTerms'
import { FILLS_HEADING, GLOSS, glossNotes } from './receiptCopy'

const ALL = Object.values(GLOSS)
const sentences = (s: string) => s.split(/(?<=\.)\s+/).filter(Boolean)

describe('glosses', () => {
  it('there is one for each of the four terms', () => {
    expect(Object.keys(GLOSS).sort()).toEqual(['arrival', 'impactTiming', 'makerShare', 'spread'])
  })
  it('each is short: at most two sentences and 220 characters', () => {
    for (const g of ALL) {
      expect(sentences(g).length, g).toBeLessThanOrEqual(2)
      expect(g.length, g).toBeLessThanOrEqual(220)
    }
  })
  it('each names its term first, so the line reads alone', () => {
    expect(GLOSS.spread).toMatch(/^Spread paid:/)
    expect(GLOSS.impactTiming).toMatch(/^Impact and timing:/)
    expect(GLOSS.makerShare).toMatch(/^Maker share:/)
    expect(GLOSS.arrival).toMatch(/^Arrival price:/)
  })
  it('states the definition the code computes: the mid-price at the fill, and at arrival', () => {
    expect(GLOSS.spread).toContain('mid-price at the time of that fill')
    expect(GLOSS.impactTiming).toContain('arrival price')
    expect(GLOSS.arrival).toContain('mid-price')
    expect(GLOSS.makerShare).toContain('added liquidity')
  })
  it('no advice term, no cause: correlation, never causation', () => {
    for (const g of ALL) {
      expect(findAdviceTerms(g), g).toEqual([])
      expect(g, g).not.toMatch(/\b(due to|because of|caused|resulting from|driven by|led to|as a result of)\b/i)
    }
  })
  it('impact and timing does not claim to separate the order\'s own effect from the market', () => {
    expect(GLOSS.impactTiming).toMatch(/does not separate/)
  })
})

describe('glossNotes (the receipt\'s Notes)', () => {
  it('lists the four glosses, in the order the terms appear on the receipt', () => {
    expect(glossNotes()).toEqual([GLOSS.arrival, GLOSS.spread, GLOSS.impactTiming, GLOSS.makerShare])
  })
})

describe('receipt heading', () => {
  it('the fills section names its time zone', () => {
    expect(FILLS_HEADING).toBe('FILLS (UTC)')
  })
})
