'use client'

import type { ReactNode } from 'react'
import { ConnectAction } from '../components/ConnectPrompt'
import { CostBreakdown, InfoTip, LoadError, Skeleton } from '../ui/blocks'
import { EmptyState } from '../ui/EmptyState'
import { cn } from '../../lib/utils'
import { bps, count } from '../lib/format'
import { describeStrip } from './costStrip'
import { BPS_GLOSS } from './costsView'
import type { Headline } from './headline'
import { kpiTiles, type TileSpec } from './tiles'

/**
 * The lead of Home and Costs (app polish, 2026-12-23; it replaces the row of four equal tiles): the total cost, large, then the three
 * parts that add up to it, which are also the legend of the chart beside them. Every figure is a served value formatted by `kpiTiles` and
 * `describeStrip`; nothing is added up here. On a phone the chart comes straight after the total.
 */
function Note({ tile }: { tile: TileSpec }) {
  return <>{tile.sub}{tile.against ? <span className="block" data-testid={`against-${tile.id}`}>{tile.against}</span> : null}</>
}

export function CostLead({ headline, ordersBody, isDemo, loading = false, failed = false, onRetry, chart, footer }: {
  headline: Headline | null; ordersBody: unknown; isDemo: boolean
  /** The figures of a newly chosen period are on their way: nothing of the old period is shown under the new one's name. */
  loading?: boolean
  failed?: boolean
  onRetry?: () => void
  chart?: ReactNode
  footer?: ReactNode
}) {
  const [total, fees, unfilled] = kpiTiles(headline, ordersBody, null, null)
  const strip = describeStrip(ordersBody, headline?.feesNotMeasured ?? false)
  const noOrders = (ordersBody as { reason?: string } | null)?.reason === 'no_orders_in_window'
  const measured = /\d/.test(total.value)
  const sub = headline ? [bps(headline.totalBps), count(headline.orders, 'order')].filter(Boolean).join(', ') : total.sub
  return (
    <section aria-labelledby="lead-t" data-testid="kpi-tiles" aria-busy={loading || undefined}
      className={cn('grid min-w-0 gap-x-10 gap-y-5 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui sm:p-6', chart ? 'xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:grid-rows-[auto_1fr]' : 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')}>
      <div data-testid="home-total" className="min-w-0">
        <h2 id="lead-t" className="flex items-center gap-1 text-[16px] font-semibold text-ui-ink">Total cost<span className="-my-2"><InfoTip label="Total cost" text={BPS_GLOSS} /></span></h2>
        {loading ? <div role="status" aria-label="Loading the costs of this period" className="mt-2 flex flex-col gap-2"><Skeleton className="h-12 w-44" /><Skeleton className="h-4 w-32" /></div>
          : failed ? <div className="mt-3"><LoadError what="The costs" onRetry={onRetry ?? (() => {})} /></div>
          : (
            <>
              <p className={cn('mt-1 text-ui-ink', measured ? 'kpi-figure text-[44px] sm:text-[52px]' : 'text-[22px] font-semibold')}>{total.value}</p>
              {sub ? <p className="mt-1 text-[14px] text-ui-graphite">{sub}</p> : null}
              {total.against ? <p className="text-[14px] text-ui-graphite" data-testid="against-total">{total.against}</p> : null}
            </>
          )}
      </div>
      {chart ? <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1">{chart}</div> : null}
      <div className="flex min-w-0 flex-col gap-3">
        {loading ? <div className="flex flex-col gap-3"><Skeleton className="h-5" /><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div>
          : failed ? null
          : strip ? <CostBreakdown view={strip} feesNote={<Note tile={fees} />} unfilledNote={<Note tile={unfilled} />} />
          : noOrders ? null
          : <EmptyState title="Not measured yet" action={isDemo ? undefined : <ConnectAction />}>The cost of each order appears after the orders are synced and measured against public trades.</EmptyState>}
        {footer}
      </div>
    </section>
  )
}
