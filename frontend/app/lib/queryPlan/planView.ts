/**
 * View model for "Find orders" (F03). Pure. The sentence, the chips and every figure come from POST /ml/query/plan: the plan was validated
 * and executed by code, the sentence was rendered from the plan, and the model saw only the question. This file adds fixed words (errors,
 * refusals), formats served figures with fixed rules (one decimal for bps, two for USD) and edits a plan without a model.
 */
export interface PlanChip { id: string; label: string; field: string; value: unknown }
export interface PlanOrder { orderId: string; symbol: string | null; side: string | null; orderType: string | null; status: string | null; createdAt: string; notional: number; totalBps: number; executionBps: number | null; feesBps: number | null; costUsd: number }
export interface PlanResult {
  matched: number; shown: PlanOrder[]; medianTotalBps: number | null; thresholdMedianBps: number | null; totalCostUsd: number | null; scanned: number
  unmeasuredSkipped: number; truncatedScan: boolean; measuredInScope: number; insufficientData: boolean; medianBasis: string
}
export interface PlanApi {
  mode: 'query_plan'; plan: Record<string, unknown> | null; refused: boolean; invalid: boolean; reason: string | null; inWords: string | null; chips: PlanChip[]
  result: PlanResult | null; availableFields: string[] | null; n_calls: number; provenance: 'synthetic-demo' | 'real-user'
}

export const PLAN_COPY = {
  title: 'Find orders',
  hint: 'Ask for orders in plain words. The question becomes a plan you can read and edit; code runs the plan over the stored measurements. The model never sees your orders.',
  placeholder: 'For example: market orders on SOL at night that cost more than the median',
  demo: 'Synthetic demo: a synthetic trader\'s orders, priced with real public prints.',
  real: 'Your own orders.',
  insufficient: 'insufficient data',
  truncated: 'Only the first 5,000 orders were scanned.',
  signIn: 'Sign in to ask about your own orders.',
  failed: 'The question could not be answered. Please try again.',
  unreachable: 'The service did not answer. It may be starting up; please try again.',
  busy: 'Too many questions right now. Please try again in a few minutes.',
  invalid: 'The plan was not valid, so nothing was run.',
  refusal: {
    field_not_available: 'FillScore has no such field, so nothing was run. These are the fields a plan can use:',
    forward_looking: 'FillScore grades past orders. It does not answer questions about the future.',
    advice: 'FillScore grades past orders. It does not give advice or signals.',
    not_about_orders: 'FillScore can only look for your past orders. This question is not about them.',
    not_expressible: 'This question cannot be written as a plan with the fields below, so nothing was run:',
    empty_question: 'Type a question first.',
    other: 'This question could not be turned into a plan, so nothing was run.',
  },
} as const

export interface PlanRow { id: string; symbol: string; side: string; type: string; when: string; notional: string; totalBps: string; costUsd: string }
export interface PlanView {
  state: 'result' | 'refused' | 'invalid' | 'error'
  error: string | null; headline: string | null; code: string | null; fields: string[]
  inWords: string | null; chips: PlanChip[]; plan: Record<string, unknown> | null
  summary: string[]; rows: PlanRow[]; provenance: string | null
}
const empty: PlanView = { state: 'error', error: null, headline: null, code: null, fields: [], inWords: null, chips: [], plan: null, summary: [], rows: [], provenance: null }

const bps = (v: number) => `${v.toFixed(1)} bps`
const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const usd0 = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`
const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export function describePlan(status: number, body: unknown): PlanView {
  if (status === 0) return { ...empty, error: PLAN_COPY.unreachable }
  if (status === 401 || status === 403) return { ...empty, error: PLAN_COPY.signIn }
  if (status === 429 || status === 503) return { ...empty, error: PLAN_COPY.busy }
  if (status !== 200 || !body || typeof body !== 'object') return { ...empty, error: PLAN_COPY.failed }
  const b = body as PlanApi
  const provenance = b.provenance === 'synthetic-demo' ? PLAN_COPY.demo : PLAN_COPY.real
  if (b.refused) {
    const text = (PLAN_COPY.refusal as Record<string, string>)[b.reason ?? ''] ?? PLAN_COPY.refusal.other
    return { ...empty, state: 'refused', headline: text, code: b.reason, fields: b.availableFields ?? [], provenance }
  }
  if (b.invalid) return { ...empty, state: 'invalid', headline: PLAN_COPY.invalid, code: b.reason, fields: b.availableFields ?? [], provenance }
  if (!b.result || !b.plan) return { ...empty, error: PLAN_COPY.failed }
  const r = b.result
  const summary = [
    `${r.matched} ${plural(r.matched, 'order', 'orders')} matched, of ${r.measuredInScope} measured ${plural(r.measuredInScope, 'order', 'orders')} that fit the other filters.`,
    r.medianTotalBps === null ? `Median total cost: ${PLAN_COPY.insufficient}.` : `Median total cost of those ${r.measuredInScope} ${plural(r.measuredInScope, 'order', 'orders')}: ${bps(r.medianTotalBps)}.`,
    r.totalCostUsd === null ? `Total cost of the matched orders: ${PLAN_COPY.insufficient}.` : `Total cost of the ${r.matched} matched ${plural(r.matched, 'order', 'orders')}: ${usd(r.totalCostUsd)}.`,
    ...(r.unmeasuredSkipped > 0 ? [`${r.unmeasuredSkipped} ${plural(r.unmeasuredSkipped, 'order', 'orders')} passed the filters but had no measurement and ${plural(r.unmeasuredSkipped, 'is', 'are')} not counted.`] : []),
    ...(r.truncatedScan ? [PLAN_COPY.truncated] : []),
  ]
  return {
    ...empty, state: 'result', inWords: b.inWords, chips: b.chips, plan: b.plan, summary, provenance,
    rows: r.shown.map((o) => ({ id: o.orderId, symbol: o.symbol ?? '', side: o.side ?? '', type: o.orderType ?? '', when: when(o.createdAt), notional: usd0(o.notional), totalBps: bps(o.totalBps), costUsd: usd(o.costUsd) })),
  }
}

export type PlanEdit =
  | { kind: 'remove'; id: string }
  | { kind: 'limit'; value: number }
  | { kind: 'sort'; by: string; direction: 'asc' | 'desc' }
  | { kind: 'side'; value: 'BUY' | 'SELL' | null }

/** The edited copy of a plan (the original is not changed). The limit chip is never removed. */
export function editPlan(plan: Record<string, unknown>, e: PlanEdit): Record<string, unknown> {
  const p: Record<string, unknown> = { ...plan }
  if (e.kind === 'limit') p.limit = e.value
  else if (e.kind === 'sort') p.sort = { by: e.by, direction: e.direction }
  else if (e.kind === 'side') { if (e.value === null) delete p.side; else p.side = e.value }
  else if (e.id === 'hours') { delete p.utc_hour_from; delete p.utc_hour_to }
  else if (e.id !== 'limit') delete p[e.id]
  return p
}
