'use client'

import type { ReactNode } from 'react'
import { Card, PartSwatch } from '../ui/blocks'
import { TypeBars } from '../ui/charts/TypeBars'
import { bps, count, money } from '../lib/format'
import type { GradeView, Headline } from './headline'
import { CostLead } from './CostLead'
import { CostliestOrders } from './CostliestOrders'
import { CostByDay } from './CostByDay'
import { GradesCard } from './GradesCard'
import { joinQuery } from '../lib/period'
import { BPS_GLOSS, costEstimateView, typeRows } from './costsView'
import type { CostVsExpected } from './scoreV2'
import type { OrderRow } from './ordersTable'
import type { Request } from './useServed'

export interface CostsProps {
  headline: Headline | null
  ordersBody: unknown
  /** The orders summary of a newly chosen period is loading, or did not load. */
  loading?: boolean
  failed?: boolean
  onRetry?: () => void
  grade: GradeView | null
  band: [number, number] | null
  costVs: CostVsExpected | undefined
  /** The locked rule-based grade (scoring v1), printed beside the measured one so a reader never meets two letters unexplained (I4). */
  v1: { grade: string | null | undefined; score: number | null | undefined }
  isDemo: boolean
  facts: Array<[string, string]>
  freshness?: ReactNode
  periodLabel: string
  query: string
  /** The period in the address as extra query parameters ('' for the whole history; with compare=previous when comparing). */
  windowQs: string
  /** The same period without the comparison, for the cards that do not compare. */
  periodQs?: string
  /** The server's first answers for the two cards that read their own data. */
  initialDays?: unknown
  initialCostliest?: unknown
  request: Request
  onOpenOrder: (row: OrderRow, origin: DOMRect | null) => void
}

const TH = 'py-1.5 pr-2 text-right font-medium'
const TD = 'py-1.5 pr-2 text-right tabular-nums'

/**
 * Costs: the total and its three parts, then when (per day), on what (order type, costliest orders), and how it compares (the model's
 * estimate, the grades). Every figure is a served value formatted by a view model.
 */
export function CostsView(p: CostsProps) {
  const rows = typeRows(p.ordersBody)
  const est = costEstimateView(p.costVs)
  const windowed = p.windowQs !== ''
  return (
    <div className="flex flex-col gap-4" data-testid="costs-view">
      <CostLead headline={p.headline} ordersBody={p.ordersBody} isDemo={p.isDemo} loading={p.loading} failed={p.failed} onRetry={p.onRetry} />
      <CostByDay request={p.request} query={joinQuery(p.query, p.windowQs)} isDemo={p.isDemo} initial={windowed ? undefined : p.initialDays} />
      <div className="grid gap-4 xl:grid-cols-2">
        <CostliestOrders request={p.request} query={joinQuery(p.query, p.periodQs ?? '')} initial={windowed ? undefined : p.initialCostliest} onOpenOrder={p.onOpenOrder} />
        <Card title="By order type" sentence="Both bars are on one scale, in the same three parts." id="type">
          {rows.length ? (
            <>
              <TypeBars rows={rows} />
              <div role="region" aria-label="Cost by order type, as a table" tabIndex={0} className="overflow-x-auto">
                <table className="w-full border-collapse text-[13px] text-ui-ink">
                  <caption className="sr-only">The same values as the bars</caption>
                  <thead><tr className="text-left text-ui-graphite">
                    <th className="py-1.5 pr-2 font-medium">Type</th><th className={TH}>Orders</th>
                    <th className={TH}><span className="inline-flex items-center gap-1.5"><PartSwatch part="fees" />Fees</span></th>
                    <th className={TH}><span className="inline-flex items-center gap-1.5"><PartSwatch part="missed" />Unfilled (modelled)</span></th>
                    <th className={TH}><span className="inline-flex items-center gap-1.5"><PartSwatch part="execution" />Execution</span></th>
                  </tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.type} className="border-t border-ui-rule"><td className="py-1.5 pr-2">{r.type}</td><td className={TD}>{r.orders}</td><td className={TD}>{money(r.fees)}</td><td className={TD}>{money(r.unfilled)}</td><td className={TD}>{money(r.execution)}</td></tr>)}</tbody>
                </table>
              </div>
              {rows.some((r) => r.execution < 0) ? <p className="text-[13px] text-ui-graphite">A minus in Execution means the fills came out better than the market price at arrival. It has no bar.</p> : null}
            </>
          ) : <p className="text-[14px] text-ui-graphite">Insufficient data: the server sent no totals by order type for this period.</p>}
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Against the cost estimate" id="estimate" testid="cost-estimate"
          info="The estimate is what market orders of that size usually cost in the same hour, from a square-root model fitted to public trades. It is an estimate, not a promise."
          sentence="Market orders, against what orders of that size usually cost in the same hour.">
          {est.kind === 'state' ? <p className="text-[14px] text-ui-ink" data-testid="cost-estimate-state">{est.text}</p> : (
            <>
              <dl className="grid grid-cols-2 gap-3">
                <div><dt className="text-[13px] text-ui-graphite">Paid</dt><dd className="kpi-figure">{est.paid}</dd></div>
                <div><dt className="text-[13px] text-ui-graphite">Cost estimate</dt><dd className="kpi-figure">{est.estimate}</dd></div>
              </dl>
              {/* outside the list: a definition list holds only terms and definitions (axe definition-list) */}
              <p className="text-[14px] text-ui-ink">Difference {est.difference}, {est.interval}, {est.orders}.</p>
              <p className="text-[13px] text-ui-graphite">A negative figure means a lower cost than the estimate. The interval is the range the difference plausibly lies in.</p>
            </>
          )}
        </Card>
        <GradesCard grade={p.grade} band={p.band} v1={p.v1} windowed={windowed} isDemo={p.isDemo} stampPeriod={p.periodLabel} />
      </div>
      <Card title="What this covers" id="scope" testid="scope-facts">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[14px] sm:grid-cols-3 lg:grid-cols-5">
          {p.facts.map(([k, v]) => <div key={k}><dt className="text-[13px] text-ui-graphite">{k}</dt><dd className="text-ui-ink">{v}</dd></div>)}
        </dl>
        <p className="text-[14px] text-ui-graphite">{p.headline && bps(p.headline.totalBps) ? `${count(p.headline.orders, 'order')} in the total, ${bps(p.headline.totalBps)} of their value. ` : ''}<span>{BPS_GLOSS}</span></p>
        {p.freshness}
      </Card>
    </div>
  )
}
