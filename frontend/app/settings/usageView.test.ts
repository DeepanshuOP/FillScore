import { describe, expect, it } from 'vitest'
import { allowanceLines, usedLines, usageRows, COUNTING_NOTE, USAGE_HREF } from './usageView'
import { findAdviceTerms } from '../../../backend/src/constants/adviceTerms'

// Hand values: a Deep review costs 9 units and a Quick one 1 (ml-service/config/budget.py). The service sends the counts; the page
// only words them and never adds or divides.
//   unitsLeft 5  -> deepLeft 0 (5 // 9), quickLeft 5      -> "0 full reviews or 5 short reviews"
//   unitsLeft 18 -> deepLeft 2 (18 // 9), quickLeft 18
//   unitsLeft 9  -> deepLeft 1, quickLeft 9                -> singular "1 full review"
const block = (unitsLeft: number, deepLeft: number, quickLeft: number) => ({ unitsLeft, deepLeft, quickLeft })

describe('allowanceLines', () => {
  it('words the served counts for the account and for the day', () => {
    expect(allowanceLines(200, { account: block(5, 0, 5), day: block(18, 2, 18), units: { deep: 9, quick: 1 } })).toEqual([
      'This account can start 0 full reviews or 5 short reviews now.',
      'The daily allowance for all accounts has room for 2 full reviews or 18 short reviews.',
    ])
  })

  it('uses the singular for one', () => {
    expect(allowanceLines(200, { account: block(9, 1, 9), day: null })).toEqual([
      'This account can start 1 full review or 9 short reviews now.',
    ])
  })

  it('says a limit that is off is not set, and prints no figure for it', () => {
    expect(allowanceLines(200, { account: null, day: null })).toEqual(['No review limit is set for this account or for the day.'])
  })

  it('says a demo account runs no review on request', () => {
    expect(allowanceLines(200, { account: block(900, 100, 900), day: null, demo: true })).toEqual(['Demo accounts run no review on request.'])
  })

  it('says insufficient data when the service did not answer or answered with something else', () => {
    const none = ['Insufficient data: the allowance could not be read.']
    expect(allowanceLines(503, null)).toEqual(none)
    expect(allowanceLines(200, { account: { unitsLeft: 'x' } })).toEqual(none)
    expect(allowanceLines(200, null)).toEqual(none)
    expect(allowanceLines(null, null)).toEqual([])
  })

  it('passes the advice check', () => {
    const text = allowanceLines(200, { account: block(5, 0, 5), day: block(18, 2, 18) }).join(' ')
    expect(findAdviceTerms(text)).toEqual([])
  })
})

// Server features 2, step 4. The service serves the units used and the limits (config/budget.py `used`), so the page prints them as served.
// Hand values (the same account as ml-service/tests/test_budget.py): used 11 of 27 in the hour, 12 of 72 for all accounts today, 11 by this
// account today; one unit is a short review, 2 an Ask question, 9 a full review.
const USED = { account: { unitsUsed: 11, unitsLimit: 27 }, day: { unitsUsed: 12, unitsLimit: 72 }, accountToday: { unitsUsed: 11 }, askUnits: 2 }
describe('usedLines', () => {
  it('words the served counts: this account today, this account in the hour, all accounts today, and what a unit is', () => {
    expect(usedLines(200, { used: USED, units: { deep: 9, quick: 1 } })).toEqual([
      'This account used 11 units today.',
      'In the last hour this account used 11 of 27 units.',
      'All accounts used 12 of 72 units today.',
      'One unit is a short review, 2 units an Ask question and 9 units a full review.',
    ])
  })
  it('uses the singular and prints a limit that is off as no figure', () => {
    expect(usedLines(200, { used: { account: null, day: null, accountToday: { unitsUsed: 1 }, askUnits: 2 }, units: { deep: 9, quick: 1 } })).toEqual([
      'This account used 1 unit today.',
      'One unit is a short review, 2 units an Ask question and 9 units a full review.',
    ])
  })
  it('uses the singular for an Ask question that costs 1 unit (found in the release QA: it read "1 units")', () => {
    expect(usedLines(200, { used: { account: null, day: null, accountToday: { unitsUsed: 3 }, askUnits: 1 }, units: { deep: 9, quick: 1 } })[1])
      .toBe('One unit is a short review, 1 unit an Ask question and 9 units a full review.')
  })
  it('prints no unit sentence when a short review is not 1 unit (it would state a wrong number)', () => {
    expect(usedLines(200, { used: { account: null, day: null, accountToday: { unitsUsed: 3 }, askUnits: 1 }, units: { deep: 9, quick: 2 } })).toEqual(['This account used 3 units today.'])
  })
  it('prints a served zero as zero (the service counts every use) and nothing for an answer without counts', () => {
    expect(usedLines(200, { used: { account: null, day: null, accountToday: { unitsUsed: 0 }, askUnits: 2 }, units: { deep: 9, quick: 1 } })[0]).toBe('This account used 0 units today.')
    expect(usedLines(200, { account: block(5, 0, 5), day: null })).toEqual([])
    expect(usedLines(null, null)).toEqual([])
    expect(usedLines(503, null)).toEqual([])
  })
  it('passes the advice check', () => {
    expect(findAdviceTerms(usedLines(200, { used: USED, units: { deep: 9, quick: 1 } }).join(' '))).toEqual([])
  })
})

// Hand values (backend accountUsage.test.ts): asked on 2026-12-03: syncs 3 today and 5 this month; signed reports 0 and 1; API key calls 10 and 10;
// checked exports 0 and 0.
const SERVED = { asOf: '2026-12-03T10:00:00.000Z', month: '2026-12', syncs: { today: 3, month: 5 }, signedReports: { today: 0, month: 1 }, apiKeyCalls: { today: 10, month: 10 }, exportChecks: { today: 0, month: 0 } }
describe('usageRows', () => {
  it('prints each served count as served, with the month and the time of the reading', () => {
    const v = usageRows(200, SERVED)
    expect(v.rows).toEqual([
      { key: 'syncs', label: 'Syncs', today: '3', month: '5' },
      { key: 'signedReports', label: 'Signed reports', today: '0', month: '1' },
      { key: 'apiKeyCalls', label: 'API key calls', today: '10', month: '10' },
      { key: 'exportChecks', label: 'Checked exports', today: '0', month: '0' },
    ])
    expect(v.monthLabel).toBe('December 2026')
    expect(v.asOf).toBe('Dec 3, 2026, 10:00 UTC')
    expect(v.note).toBe(COUNTING_NOTE)
  })
  it('says insufficient data for an answer that is not the expected shape, and nothing before it arrives', () => {
    for (const [s, b] of [[500, null], [200, {}], [200, { ...SERVED, syncs: { today: 'x', month: 5 } }], [200, { ...SERVED, month: 'December' }]] as const) {
      const v = usageRows(s, b)
      expect(v.rows).toEqual([])
      expect(v.unreadable).toBe('Insufficient data: the usage counts could not be read.')
    }
    expect(usageRows(null, null)).toMatchObject({ rows: [], unreadable: null })
  })
  it('the counting note says counts start when counting began, and passes the advice check', () => {
    expect(COUNTING_NOTE).toMatch(/began/)
    expect(findAdviceTerms(COUNTING_NOTE)).toEqual([])
  })
  it('the refusal link points at Settings > Usage', () => {
    expect(USAGE_HREF).toBe('/app/settings?section=usage')
  })
})
