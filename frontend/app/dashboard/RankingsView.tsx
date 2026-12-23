'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, LoadError, Skeleton } from '../ui/blocks';
import { Segmented } from '../ui/Segmented';
import { useServed } from './useServed';
import { Disclosure } from '../ui/Disclosure';
import { EmptyState } from '../ui/EmptyState';
import { RankTable } from '../ui/charts/RankPlot';
import { CompareBars } from '../ui/charts/CompareBars';
import { describeRankPlot, rankAnswer } from './rankingsView';
import { RANK_LEVEL, RANK_MIN_ORDERS } from '../utils/rankConstants';
import { describeRankings, type RankingsApi, type VenueApi } from './explainView';

/** Shown instead of a chart when every group's median and interval print as 0.0 bps (the table below keeps the values). */
const ALL_ZERO_LINE = 'Execution cost rounds to 0.0 bps in every group; total cost includes fees.';

type Json = { status: number; body: unknown };
interface Props { query: string; request: (path: string, init?: { method?: string; body?: unknown }) => Promise<Json> }

const withParams = (path: string, query: string, extra: Record<string, string> = {}) => {
  const u = new URLSearchParams(query.replace(/^\?/, ''));
  for (const [k, v] of Object.entries(extra)) u.set(k, v);
  const s = u.toString();
  return s ? `${path}?${s}` : path;
};

/**
 * Comparisons (design v5; was Rankings): the median execution cost per group as horizontal bars with a 90% interval whisker and a
 * zero line, group names on the left. Groups under the order floor are not drawn: they are listed under "Too few orders to compare"
 * with their counts (a true finding about the data, PROPOSAL §4 row 11). Venues are compared only when the account has two.
 */
export default function RankingsView({ query, request }: Props) {
  const [by, setBy] = useState<'symbol' | 'hour'>('symbol');
  const [served, retry] = useServed(request, withParams('/audit/rankings', query, { by }));
  const [venue] = useServed(request, withParams('/audit/venue-comparison', query));
  const [held, setHeld] = useState<{ by: 'symbol' | 'hour'; body: unknown } | null>(null);
  const real = query === '';

  // the grouping on screen stays, dimmed, until the new one's answer replaces it; its title says which grouping is drawn
  if (served.state === 'ready' && held?.body !== served.body) setHeld({ by, body: served.body });
  const drawn = served.state === 'ready' ? { by, body: served.body } : served.state === 'loading' ? held : null;
  const view = drawn ? describeRankPlot(drawn.body as RankingsApi) : null;
  const shownBy = drawn?.by ?? by;
  const answer = view && !view.allZero ? rankAnswer(view) : null;
  const venueBody = venue.state === 'ready' ? (venue.body as VenueApi) : null;
  const venueBuckets = venueBody?.buckets.filter((b) => !b.note || b.venues.length > 1) ?? [];

  return (
    <div data-testid="explain-panel" className="flex flex-col gap-4">
      <div data-testid="explain-rankings">
        <Card title={`Median execution cost by ${shownBy === 'symbol' ? 'symbol' : 'hour of the day'}`} id="compare"
          info={`Execution cost is how far the fills were from the market price at arrival, without fees. Rank 1 paid the least; groups whose intervals overlap share a rank. A group needs at least ${view?.minOrders ?? RANK_MIN_ORDERS} measured orders to be compared.`}
          source="Measured against Binance public trades. Execution cost excludes fees; a minus means better than the market price at arrival.">
          <div className="w-fit"><Segmented label="Group by" value={by} onChange={setBy} options={[['symbol', 'Symbol'], ['hour', 'Hour']]} /></div>
          {served.state === 'error' ? <LoadError what="The comparisons" onRetry={retry} />
            : !view ? <div role="status" aria-label="Loading the comparisons" className="flex flex-col gap-3"><Skeleton className="h-7 w-full max-w-xl" />{[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-10" />)}</div>
              : view.empty ? <EmptyState title="No measured orders yet">Comparisons appear after the orders are synced and measured against public trades.</EmptyState>
                : (
                  <div key={shownBy} className="fa-refresh flex flex-col gap-4" data-stale={served.state === 'loading' || undefined}>
                    {answer ? <p className="max-w-[60ch] text-[18px] leading-7 font-medium tracking-[-0.01em] text-ui-ink" data-testid="compare-answer">{answer}</p> : null}
                    {view.allZero ? (
                      <p className="text-[14px] text-ui-ink" data-testid="compare-all-zero">{ALL_ZERO_LINE}</p>
                    ) : view.ranked.length ? <CompareBars rows={view.ranked} level={view.level} /> : (
                      <p className="text-[14px] text-ui-ink" data-testid="compare-none">No group has {view.minOrders} measured orders yet, so none can be compared.</p>
                    )}
                    {view.tooFew.length ? (
                      <div data-testid="compare-too-few">
                        <h3 className="text-[14px] font-semibold text-ui-ink">Too few orders to compare (fewer than {view.minOrders})</h3>
                        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                          {view.tooFew.map((g) => <li key={g.key} className="text-[14px] text-ui-graphite"><span className="text-ui-ink">{g.key}</span>: {g.n} {g.n === 1 ? 'order' : 'orders'}</li>)}
                        </ul>
                      </div>
                    ) : null}
                    {view.ranked.length ? (
                      <Disclosure summary="Show the same values as a table">
                        <RankTable view={view} />
                        {/* the table has a Note column from 768 px; below that the ties are listed under it */}
                        {view.ranked.some((r) => r.tie) ? (
                          <ul className="mt-3 flex flex-col gap-1 text-[13px] text-ui-graphite md:hidden">
                            {view.ranked.filter((r) => r.tie).map((r) => <li key={r.key}>{r.key}: {r.tie}</li>)}
                          </ul>
                        ) : null}
                      </Disclosure>
                    ) : null}
                  </div>
                )}
        </Card>
      </div>

      {venueBuckets.length ? (
        <div data-testid="explain-venue">
          <Card title="Venues" sentence="Compared inside the same symbol and size bucket, from the account's own fills." id="venues"
            info="Venues are compared only inside the same symbol and size bucket, so a venue is never judged on bigger orders than another.">
            <div className="flex flex-col gap-1.5">
              {venueBuckets.map((b) => (
                <p key={`${b.symbol}:${b.bucket}`} className="text-[14px] text-ui-graphite">
                  <span className="text-ui-ink">{b.symbol} {b.bucket}</span>: {b.note ?? describeRankings({ by: 'venue', level: RANK_LEVEL, minOrders: RANK_MIN_ORDERS, groups: b.venues }).rows.join(' ')}
                </p>
              ))}
            </div>
          </Card>
        </div>
      ) : real && venueBody ? (
        <div data-testid="explain-venue" className="text-[14px] text-ui-graphite">
          Connect a second exchange to compare venues. <Link href="/app/connect" className="text-ui-ink">Connect an exchange</Link>
        </div>
      ) : null}
    </div>
  );
}
