'use client'

import { useMemo } from 'react'
import { Card, LoadError, PartSwatch } from '../ui/blocks'
import { CostDays } from '../ui/charts/CostDays'
import { Disclosure } from '../ui/Disclosure'
import { costByDayView, legendBefore, type CostByDayView } from './costByDayView'
import { costByDayPath } from './cardPaths'
import { useServed, type Request, type Served } from './useServed'

function useCostByDay(request: Request, query: string, initial: unknown): { served: Served; view: CostByDayView | null; retry: () => void } {
  const [served, retry] = useServed(request, costByDayPath(query), initial)
  const view = useMemo(() => (served.state === 'ready' ? costByDayView(served.body) : null), [served])
  return { served, view, retry }
}

/** Home's chart: the days beside the total, whose parts are its legend. The table of the same values is on Costs. */
export function HomeCostByDay({ request, query, initial }: { request: Request; query: string; initial?: unknown }) {
  const { served, view, retry } = useCostByDay(request, query, initial)
  return (
    <div data-testid="home-cost-by-day" className="flex min-w-0 flex-col gap-1">
      <h3 className="text-[16px] font-semibold text-ui-ink">Cost per day</h3>
      {served.state === 'error' ? <LoadError what="The daily costs" onRetry={retry} />
        : view?.kind === 'state' ? <p className="text-[14px] text-ui-graphite">{view.text}</p>
        : <CostDays rows={view?.rows ?? null} compare={view?.compare} height={208} tableAt="The same values are in a table on Costs." />}
    </div>
  )
}

/**
 * "Cost per day" on Costs (orders of 2026-12-03, step 3): the chart, the previous period as a lighter second column when comparing, and a
 * table with the same values. The days and their sums come from the server (`GET /audit/cost-by-day`); the browser adds nothing up.
 */
export function CostByDay({ request, query, isDemo, initial }: { request: Request; query: string; isDemo: boolean; initial?: unknown }) {
  const { served, view, retry } = useCostByDay(request, query, initial)
  const table = view?.kind === 'rows' ? view : null
  return (
    <Card title="Cost per day" id="by-day" testid="cost-by-day" sentence="Each order counts on the day it was placed (UTC)."
      info="A day's total is its fees, its unfilled orders (modelled: nobody paid that cost) and its execution, added up. A day with no orders has no column."
      source={`Cost ($), measured against Binance public trades${isDemo ? '; fees at the published rate, not independently measured' : ''}.`}>
      {served.state === 'error' ? <LoadError what="The daily costs" onRetry={retry} />
        : view?.kind === 'state' ? <p className="text-[14px] text-ui-graphite" data-testid="cost-by-day-state">{view.text}</p> : (
          <>
            <CostDays rows={table?.rows ?? null} compare={table?.compare} height={240} tableAt="The same values are in the table below." />
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ui-graphite">
              <span className="inline-flex items-center gap-1.5"><PartSwatch part="fees" />Fees</span>
              <span className="inline-flex items-center gap-1.5"><PartSwatch part="missed" />Unfilled orders (modelled)</span>
              <span className="inline-flex items-center gap-1.5"><PartSwatch part="execution" />Execution</span>
              {table?.compare ? <span className="inline-flex items-center gap-1.5" data-testid="cost-by-day-legend"><span aria-hidden="true" className="inline-block size-2.5 rounded-[3px] bg-ui-edge opacity-45" />{legendBefore(table.previousDays)}</span> : null}
            </p>
            {table?.previousNote ? <p className="text-[14px] text-ui-graphite" data-testid="cost-by-day-previous">Previous period: {table.previousNote}</p> : null}
            {table ? (
              <Disclosure summary="Show the table" wide>
                <div role="region" aria-label="Cost per day, as a table" tabIndex={0} className="max-h-80 overflow-auto">
                  <table className="w-full border-collapse text-[13px] text-ui-ink" data-testid="cost-by-day-table">
                    <caption className="sr-only">The same values as the chart</caption>
                    <thead className="sticky top-0 bg-ui-raised"><tr className="text-left text-ui-graphite">
                      <th className="py-1.5 pr-2 font-medium">Day (UTC)</th><th className="py-1.5 pr-2 text-right font-medium">Orders</th><th className="py-1.5 pr-2 text-right font-medium">Total</th>
                      <th className="py-1.5 pr-2 text-right font-medium">Fees</th><th className="py-1.5 pr-2 text-right font-medium">Unfilled (modelled)</th><th className="py-1.5 pr-2 text-right font-medium">Execution</th>
                      {table.compare ? <th className="py-1.5 text-right font-medium">Previous period, total</th> : null}
                    </tr></thead>
                    <tbody>{table.rows.map((r) => (
                      <tr key={r.day} className="border-t border-ui-rule" data-day={r.day}>
                        <td className="py-1.5 pr-2 whitespace-nowrap">{r.day}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.orders}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.totalText}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums">{r.feesText}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.unfilledText}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.executionText}</td>
                        {table.compare ? <td className="py-1.5 text-right tabular-nums">{r.prevText ? `${r.prevText} on ${r.prevDay}` : ''}</td> : null}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </Disclosure>
            ) : null}
          </>
        )}
    </Card>
  )
}
