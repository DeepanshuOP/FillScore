import { describe, expect, it } from 'vitest'
import { describePlan, editPlan, PLAN_COPY, type PlanApi } from './planView'

const result = {
  matched: 2, medianTotalBps: 4.5, thresholdMedianBps: 4.5, totalCostUsd: 3.75, scanned: 12, unmeasuredSkipped: 1, truncatedScan: false, measuredInScope: 7, insufficientData: false,
  medianBasis: 'measured orders of the account that match the other filters',
  shown: [{ orderId: 'o9', symbol: 'SOLUSDT', side: 'BUY', orderType: 'MARKET', status: 'FILLED', createdAt: '2024-01-02T23:15:00Z', notional: 1500, totalBps: 12.34, executionBps: 10, feesBps: 2.34, costUsd: 1.851 }],
}
const ok: PlanApi = {
  mode: 'query_plan', plan: { symbol: 'SOLUSDT', side: 'BUY', order_type: 'MARKET', utc_hour_from: 22, utc_hour_to: 23, cost: { metric: 'total_bps', op: 'gt', versus: 'median' }, sort: { by: 'total_bps', direction: 'desc' }, limit: 20 },
  refused: false, invalid: false, reason: 'ok', inWords: 'Buy market orders on SOLUSDT.', n_calls: 1, provenance: 'synthetic-demo', availableFields: null, result,
  chips: [{ id: 'symbol', label: 'Symbol: SOLUSDT', field: 'symbol', value: 'SOLUSDT' }, { id: 'hours', label: 'UTC hours: 22 to 23', field: 'utc_hours', value: { from: 22, to: 23 } }, { id: 'limit', label: 'At most 20', field: 'limit', value: 20 }],
}

describe('describePlan', () => {
  it('keeps the served sentence and chips and formats each served figure with fixed rules', () => {
    const v = describePlan(200, ok)
    expect(v.state).toBe('result')
    expect(v.inWords).toBe('Buy market orders on SOLUSDT.')
    expect(v.chips.map((c) => c.label)).toEqual(['Symbol: SOLUSDT', 'UTC hours: 22 to 23', 'At most 20'])
    // 12.34 -> 12.3 bps, 1.851 -> $1.85, 1500 -> $1,500, 23:15Z -> 2024-01-02 23:15 UTC
    expect(v.rows).toEqual([{ id: 'o9', symbol: 'SOLUSDT', side: 'BUY', type: 'MARKET', when: '2024-01-02 23:15 UTC', notional: '$1,500', totalBps: '12.3 bps', costUsd: '$1.85' }])
    expect(v.summary).toEqual([
      '2 orders matched, of 7 measured orders that fit the other filters.',
      'Median total cost of those 7 orders: 4.5 bps.',
      'Total cost of the 2 matched orders: $3.75.',
      '1 order passed the filters but had no measurement and is not counted.',
    ])
    expect(v.provenance).toBe(PLAN_COPY.demo)
  })

  it('says insufficient data where there is no population, never zero', () => {
    const v = describePlan(200, { ...ok, result: { ...result, matched: 0, measuredInScope: 0, medianTotalBps: null, totalCostUsd: null, insufficientData: true, shown: [], unmeasuredSkipped: 0 } })
    expect(v.summary).toEqual(['0 orders matched, of 0 measured orders that fit the other filters.', `Median total cost: ${PLAN_COPY.insufficient}.`, `Total cost of the matched orders: ${PLAN_COPY.insufficient}.`])
    expect(v.rows).toEqual([])
  })

  it('notes a truncated scan', () => {
    expect(describePlan(200, { ...ok, result: { ...result, truncatedScan: true } }).summary.at(-1)).toBe(PLAN_COPY.truncated)
  })

  it('words a refusal from its reason code and lists the fields the schema has', () => {
    const v = describePlan(200, { ...ok, plan: null, refused: true, reason: 'field_not_available', inWords: null, chips: [], result: null, availableFields: ['symbol', 'side'] })
    expect(v.state).toBe('refused')
    expect(v.headline).toBe(PLAN_COPY.refusal.field_not_available)
    expect(v.fields).toEqual(['symbol', 'side'])
    expect(describePlan(200, { ...ok, plan: null, refused: true, reason: 'advice', result: null, chips: [] }).headline).toBe(PLAN_COPY.refusal.advice)
    expect(describePlan(200, { ...ok, plan: null, refused: true, reason: 'something_new', result: null, chips: [] }).headline).toBe(PLAN_COPY.refusal.other)
  })

  it('says nothing was run for an invalid plan, with the reason code as served', () => {
    const v = describePlan(200, { ...ok, plan: null, invalid: true, reason: 'window_in_future', result: null, chips: [] })
    expect(v.state).toBe('invalid')
    expect(v.headline).toBe(PLAN_COPY.invalid)
    expect(v.code).toBe('window_in_future')
  })

  it('uses fixed words for errors and never the server text', () => {
    expect(describePlan(401, { detail: 'secret' }).error).toBe(PLAN_COPY.signIn)
    expect(describePlan(429, { detail: 'secret' }).error).toBe(PLAN_COPY.busy)
    expect(describePlan(500, { detail: 'secret' }).error).toBe(PLAN_COPY.failed)
    expect(describePlan(0, null).error).toBe(PLAN_COPY.unreachable)
    for (const s of [401, 403, 429, 500, 0]) expect(JSON.stringify(describePlan(s, { detail: 'secret' }))).not.toContain('secret')
  })
})

describe('editPlan', () => {
  const plan = ok.plan as Record<string, unknown>
  it('removes a filter by chip id and leaves the others', () => {
    expect(editPlan(plan, { kind: 'remove', id: 'symbol' })).toEqual({ ...plan, symbol: undefined })
    const noHours = editPlan(plan, { kind: 'remove', id: 'hours' })
    expect('utc_hour_from' in noHours || 'utc_hour_to' in noHours).toBe(false)
    expect(editPlan(plan, { kind: 'remove', id: 'cost' }).cost).toBeUndefined()
    expect(editPlan(plan, { kind: 'remove', id: 'limit' }).limit).toBe(20)             // the limit is never removed
  })
  it('sets the limit, the sort and the side', () => {
    expect(editPlan(plan, { kind: 'limit', value: 50 }).limit).toBe(50)
    expect(editPlan(plan, { kind: 'sort', by: 'cost_usd', direction: 'asc' }).sort).toEqual({ by: 'cost_usd', direction: 'asc' })
    expect(editPlan(plan, { kind: 'side', value: 'SELL' }).side).toBe('SELL')
    expect(editPlan(plan, { kind: 'side', value: null }).side).toBeUndefined()
  })
  it('does not change the plan it was given', () => {
    const before = JSON.stringify(plan)
    editPlan(plan, { kind: 'remove', id: 'symbol' })
    expect(JSON.stringify(plan)).toBe(before)
  })
})
