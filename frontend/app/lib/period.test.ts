import { describe, it, expect } from 'vitest'
import { periodFromParams, periodQuery, joinQuery, periodWords, nextDay, previousSentence, againstLine, WHOLE_HISTORY, type PreviousBlock } from './period'

// The period picker's pure rules (orders of 2026-12-03, step 2). The browser formats served values and builds the address;
// it computes no money figure and no difference. A period is [from, to): `to` is the exclusive end the server expects.
const params = (o: Record<string, string>) => (k: string) => o[k] ?? null

describe('periodFromParams: only a valid window is a window', () => {
  it('no parameters: the whole history', () => {
    expect(periodFromParams(params({}))).toEqual({ from: null, to: null, compare: false })
    expect(WHOLE_HISTORY).toEqual({ from: null, to: null, compare: false })
  })
  it('a month and compare', () => {
    expect(periodFromParams(params({ from: '2024-01-01', to: '2024-02-01', compare: 'previous' }))).toEqual({ from: '2024-01-01', to: '2024-02-01', compare: true })
  })
  it.each([
    ['one end only', { from: '2024-01-01' }],
    ['an impossible date', { from: '2024-02-30', to: '2024-03-01' }],
    ['text', { from: 'x', to: 'y' }],
    ['from after to', { from: '2024-02-01', to: '2024-01-01' }],
    ['an empty window', { from: '2024-02-01', to: '2024-02-01' }],
    ['an instant (the picker writes dates only)', { from: '2024-01-01T00:00:00Z', to: '2024-02-01' }],
  ])('%s reads as the whole history (the server would answer 400)', (_n, o) => {
    expect(periodFromParams(params(o))).toEqual({ from: null, to: null, compare: false })
  })
  it('compare without a window is off', () => {
    expect(periodFromParams(params({ compare: 'previous' }))).toEqual({ from: null, to: null, compare: false })
  })
  it('a compare value other than previous is off', () => {
    expect(periodFromParams(params({ from: '2024-01-01', to: '2024-02-01', compare: 'next' })).compare).toBe(false)
  })
})

describe('periodQuery', () => {
  it('whole history adds nothing', () => { expect(periodQuery(WHOLE_HISTORY)).toBe('') })
  it('a window', () => { expect(periodQuery({ from: '2024-01-01', to: '2024-02-01', compare: false })).toBe('&from=2024-01-01&to=2024-02-01') })
  it('a window with compare', () => { expect(periodQuery({ from: '2024-01-01', to: '2024-02-01', compare: true })).toBe('&from=2024-01-01&to=2024-02-01&compare=previous') })
})

describe('joinQuery: the period follows an existing query or starts one', () => {
  it('after a query that has a "?"', () => { expect(joinQuery('?userId=demo-moderate', '&from=2024-01-01&to=2024-02-01')).toBe('?userId=demo-moderate&from=2024-01-01&to=2024-02-01') })
  it('with no query, the first parameter takes the "?"', () => { expect(joinQuery('', '&from=2024-01-01&to=2024-02-01')).toBe('?from=2024-01-01&to=2024-02-01') })
  it('nothing to add leaves the query as it is', () => { expect(joinQuery('?userId=x', '')).toBe('?userId=x'); expect(joinQuery('', '')).toBe('') })
})

describe('periodWords', () => {
  it('whole history', () => { expect(periodWords(WHOLE_HISTORY)).toBe('Whole history') })
  it('one calendar month reads as the month', () => {
    expect(periodWords({ from: '2024-01-01', to: '2024-02-01', compare: false })).toBe('January 2024')
    expect(periodWords({ from: '2024-02-01', to: '2024-03-01', compare: false })).toBe('February 2024')   // 2024 is a leap year: ends 03-01
    expect(periodWords({ from: '2023-12-01', to: '2024-01-01', compare: false })).toBe('December 2023')
  })
  it('a range names its last day (the end is exclusive): 01-05 to 01-20 is Jan 5 to Jan 19', () => {
    expect(periodWords({ from: '2024-01-05', to: '2024-01-20', compare: false })).toBe('Jan 5 – Jan 19, 2024')
  })
})

describe('nextDay (the exclusive end after the last day picked)', () => {
  it.each([['2024-01-19', '2024-01-20'], ['2024-01-31', '2024-02-01'], ['2024-02-28', '2024-02-29'], ['2024-02-29', '2024-03-01'], ['2023-12-31', '2024-01-01']])('%s -> %s', (a, b) => {
    expect(nextDay(a)).toBe(b)
  })
})

// Served previous blocks (backend/src/services/window.ts previousStatus), here as the server sends them.
const OK: PreviousBlock = { available: true, orders: 21, window: { from: '2023-12-31T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 10 } }
const NO_BEFORE: PreviousBlock = { available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: '2024-01-01T00:00:00.000Z',
  window: { from: '2023-12-01T00:00:00.000Z', to: '2024-01-01T00:00:00.000Z', days: 31 } }
const FEW: PreviousBlock = { available: false, reason: 'too_few_orders', orders: 3, minimum: 20, firstOrderAt: '2024-01-05T00:00:00.000Z',
  window: { from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 } }

describe('previousSentence', () => {
  it('a previous window before the first order: the date the window starts from (a demo reads "no orders before Jan 1, 2024")', () => {
    expect(previousSentence(NO_BEFORE)).toBe('insufficient data: no orders before Jan 1, 2024')
  })
  it('too few orders names both numbers', () => {
    expect(previousSentence(FEW)).toBe('insufficient data: 3 orders in the 10 days before, 20 are needed')
    expect(previousSentence({ ...FEW, orders: 1 })).toBe('insufficient data: 1 order in the 10 days before, 20 are needed')
  })
  it('an available block has no insufficient sentence', () => { expect(previousSentence(OK)).toBeNull() })
})

describe('againstLine: "against $Y in the N days before", both served', () => {
  it('formats the served figure and the served length', () => {
    expect(againstLine('$0.63', OK)).toBe('against $0.63 in the 10 days before')
  })
  it('one day reads "the day before"', () => {
    expect(againstLine('$0.63', { ...OK, window: { ...OK.window, days: 1 } })).toBe('against $0.63 in the day before')
  })
  it('a half day is written with one decimal', () => {
    expect(againstLine('$0.63', { ...OK, window: { ...OK.window, days: 0.5 } })).toBe('against $0.63 in the 0.5 days before')
  })
  it('a previous window with no usable figure says so, never a zero', () => {
    expect(againstLine(null, OK)).toBe('insufficient data: this figure was not measured in the 10 days before')
  })
  it('an unavailable previous window gives the insufficient sentence', () => {
    expect(againstLine('$0.63', NO_BEFORE)).toBe('insufficient data: no orders before Jan 1, 2024')
    expect(againstLine(null, FEW)).toBe('insufficient data: 3 orders in the 10 days before, 20 are needed')
  })
  it('no comparison asked: nothing', () => { expect(againstLine('$0.63', null)).toBeNull() })
})
