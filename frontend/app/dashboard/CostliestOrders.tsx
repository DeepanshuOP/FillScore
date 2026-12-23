'use client'

import { ChevronRight } from 'lucide-react'
import { Card, LoadError, PartSwatch, Skeleton } from '../ui/blocks'
import { bps, money, textTime } from '../lib/format'
import { COSTLIEST, costliestPath } from './cardPaths'
import { isUnfilled, ledgerRows, type OrderRow } from './ordersTable'
import { useServed, type Request } from './useServed'

/**
 * "Costliest orders": the five orders with the highest cost the server measured in the period on the page. An unfilled order's cost is
 * modelled, not paid, and says so. A row opens the order's receipt. The loading state has the five rows' own shape and height, so the
 * card does not move when they come.
 */
export function CostliestOrders({ request, query, initial, onOpenOrder, className }: {
  request: Request; query: string; /** The server's first answer for `query`, when it came with the page. */ initial?: unknown
  onOpenOrder: (row: OrderRow, origin: DOMRect | null) => void; className?: string
}) {
  const [served, retry] = useServed(request, costliestPath(query), initial)
  const rows = served.state === 'ready' ? (ledgerRows(served.body) ?? []).filter((r) => r.cost !== null) : []
  return (
    <Card title="Costliest orders" sentence="Select an order to open its receipt." id="top" className={className} testid="costliest-orders">
      {served.state === 'loading' ? (
        <div role="status" aria-label="Loading the costliest orders" className="flex flex-col divide-y divide-ui-rule">
          {Array.from({ length: COSTLIEST }, (_, n) => <div key={n} className="flex h-[57px] items-center justify-between gap-3"><Skeleton className="h-9 w-44" /><Skeleton className="h-9 w-24" /></div>)}
        </div>
      ) : served.state === 'error' ? <LoadError what="The costliest orders" onRetry={retry} />
        : rows.length === 0 ? <p className="text-[14px] text-ui-graphite">No order in this period has a measured cost. Costs appear after the orders are synced and measured.</p>
        : (
          <ul className="flex flex-col divide-y divide-ui-rule">
            {rows.map((o) => (
              <li key={o.key}>
                <button type="button" disabled={!o.orderId} data-testid="costliest-row" onClick={(e) => onOpenOrder(o, e.currentTarget.getBoundingClientRect())}
                  className="group -mx-2 flex min-h-14 w-[calc(100%+16px)] items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-ui-overlay">
                  <span className="min-w-0">
                    <span className="block font-medium text-ui-ink">{o.symbol}, {o.side === 'BUY' ? 'buy' : 'sell'} {o.type.toLowerCase()}</span>
                    <span className="block text-[13px] text-ui-graphite">{textTime(o.when)}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-right">
                    <span className="block font-semibold text-ui-ink tabular-nums">{money(o.cost?.usd ?? null)}</span>
                    <span className="flex items-center justify-end gap-1.5 text-[13px] text-ui-graphite">{isUnfilled(o) ? <><PartSwatch part="missed" />modelled, not paid</> : bps(o.cost?.bps ?? null)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ui-graphite transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </button>
              </li>
            ))}
          </ul>
        )}
    </Card>
  )
}
