import { describe, expect, it } from 'vitest'
import { SAVED_AT, savedCards } from './savedCopy'

/**
 * The saved copy of the landing demo cards (docs/design/v6/DIRECTION.md 5.3): the served answers of the three public demos, saved on
 * 2026-12-17 and read through the same view models the live cards use. Hand values are the served numbers (read from the files in
 * the scratchpad on 2026-12-17: v2 `result.grade` and `result.composite`, orders-summary `shortfall.totals.total`):
 *   demo-disciplined A 93.67696144989966, total $20.39256125765597 over 144 orders, 11.22 bps
 *   demo-moderate    A 93.40556873724222, total $52.0785604695634 over 245 orders, 11.73 bps
 *   demo-aggressive  A 94.34969957374337, total $62.358316088748246 over 310 orders, 10.18 bps
 * These agree with the grades docs/HANDOFF.md records for v2.3.0 (aggressive 94.35, moderate 93.41, disciplined 93.68).
 */
describe('saved copy of the demo cards', () => {
  const cards = savedCards()
  it('carries its date', () => { expect(SAVED_AT).toBe('2026-12-17') })
  it.each([
    ['demo-disciplined', 93.67696144989966, 20.39256125765597, 144],
    ['demo-moderate', 93.40556873724222, 52.0785604695634, 245],
    ['demo-aggressive', 94.34969957374337, 62.358316088748246, 310],
  ])('%s: grade, total and orders are the served values', (id, score, total, orders) => {
    const c = cards[id]
    expect(c.grade).toEqual({ kind: 'graded', letter: 'A', score, scoringVersion: 'v2.3.0' })
    expect(c.headline?.totalUsd).toBe(total)
    expect(c.headline?.orders).toBe(orders)
  })
  it('covers exactly the three public demos', () => { expect(Object.keys(cards).sort()).toEqual(['demo-aggressive', 'demo-disciplined', 'demo-moderate']) })
})
