'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { Card } from '../ui/blocks'
import { Disclosure } from '../ui/Disclosure'
import { costByDayView } from './costByDayView'
import { withParams } from './ordersTable'

// Recharts loads with this card only (the Costs route), not with the shell.
const DayColumns = dynamic(() => import('../ui/charts/AppCharts').then((m) => m.DayColumns), { ssr: false, loading: () => <div className="h-[290px]" aria-hidden="true" /> })

type Json = { status: number; body: unknown }

/**
 * "Cost per day" on Costs (orders of 2026-12-03, step 3): a column chart of each UTC day's total cost, the previous period as a lighter
 * second column when comparing, a table with the same values, and a source line. The days and their sums come from the server
 * (`GET /audit/cost-by-day`); the browser adds nothing up.
 */
export function CostByDay({ request, query, isDemo }: { request: (path: string) => Promise<Json>; query: string; isDemo: boolean }) {
  const [body, setBody] = useState<{ query: string; body: unknown } | null>(null)
  useEffect(() => {
    let live = true
    request(withParams('/audit/cost-by-day', query)).then((r) => { if (live) setBody({ query, body: r.status === 200 ? r.body : null }) }).catch(() => { if (live) setBody({ query, body: null }) })
    return () => { live = false }
  }, [request, query])
  const loaded = body && body.query === query
  const view = useMemo(() => (loaded ? costByDayView(body.body) : null), [loaded, body])
  return (
    <Card title="Cost per day" id="by-day" testid="cost-by-day"
      sentence="The total cost of the orders placed each day (UTC). A day with no orders has no column."
      info="Total cost is the three parts of Where the cost came from added up for the day: fees, unfilled orders (modelled) and execution. Unfilled orders were never paid: their cost is modelled."
      source={isDemo ? 'Your orders, measured against Binance public trades. Fees are at the published rate, not independently measured.' : 'Your orders, measured against Binance public trades.'}>
      {!view ? <div className="h-[290px]" role="status" aria-label="Loading the daily costs" /> : view.kind === 'state' ? <p className="text-[14px] text-ui-graphite" data-testid="cost-by-day-state">{view.text}</p> : (
        <>
          <DayColumns compare={view.compare} rows={view.rows.map((r) => ({ day: r.day, label: r.label, orders: r.orders, total: r.total, totalText: r.totalText, prev: r.prev, prevDay: r.prevDay, prevText: r.prevText }))} />
          {view.compare ? (
            <p className="text-[13px] text-ui-graphite" data-testid="cost-by-day-legend">
              <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-[3px] bg-[var(--ui-series-1)]" />This period
              <span aria-hidden="true" className="mr-1.5 ml-4 inline-block size-2.5 rounded-[3px] bg-[var(--ui-series-1)] opacity-30" />The {view.previousDays ?? ''} days before, day by day
            </p>
          ) : null}
          {view.previousNote ? <p className="text-[14px] text-ui-graphite" data-testid="cost-by-day-previous">Previous period: {view.previousNote}</p> : null}
          <Disclosure summary="Show the table">
            <div role="region" aria-label="Cost per day, as a table" tabIndex={0} className="max-h-80 overflow-auto">
              <table className="w-full border-collapse text-[13px] text-ui-ink" data-testid="cost-by-day-table">
                <caption className="sr-only">The same values as the chart</caption>
                <thead className="sticky top-0 bg-ui-raised"><tr className="text-left text-ui-graphite">
                  <th className="py-1.5 pr-2 font-medium">Day (UTC)</th><th className="py-1.5 pr-2 text-right font-medium">Orders</th><th className="py-1.5 pr-2 text-right font-medium">Total</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{isDemo ? 'Fees (published rate)' : 'Fees'}</th><th className="py-1.5 pr-2 text-right font-medium">Unfilled (modelled)</th><th className="py-1.5 pr-2 text-right font-medium">Execution</th>
                  {view.compare ? <th className="py-1.5 text-right font-medium">Previous period, total</th> : null}
                </tr></thead>
                <tbody>{view.rows.map((r) => (
                  <tr key={r.day} className="border-t border-ui-rule" data-day={r.day}>
                    <td className="py-1.5 pr-2">{r.day}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.orders}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.totalText}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{r.feesText}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.unfilledText}</td><td className="py-1.5 pr-2 text-right tabular-nums">{r.executionText}</td>
                    {view.compare ? <td className="py-1.5 text-right tabular-nums">{r.prevText ? `${r.prevText} on ${r.prevDay}` : ''}</td> : null}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Disclosure>
        </>
      )}
    </Card>
  )
}
