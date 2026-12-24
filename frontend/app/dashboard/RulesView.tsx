'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Card, LoadError, PartSwatch, Skeleton } from '../ui/blocks';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { textTime } from '../lib/format';
import { describeQueue, nextStates, PANEL_COPY, queueMore, ruleFacts, type QueueApi, type QueueItemApi } from './explainView';
import { moveButtonFocus } from '../lib/rowKeys';
import { OrderReplay } from './OrderReplay';
import { withParams } from './ordersTable';
import { useServed } from './useServed';

type Json = { status: number; body: unknown };
interface Props {
  /** `?userId=demo-...` for a demo account, '' for a signed-in one. */
  query: string;
  /** A demo account is read-only: the queue is shown without review controls. */
  readOnly: boolean;
  request: (path: string, init?: { method?: string; body?: unknown }) => Promise<Json>;
}

/** Review state as a mark and a word: open (filled dot), reviewed (a tick), dismissed (dashed ring). The word carries it. */
function StateMark({ state, label }: { state: string; label: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-ui-rule bg-ui-raised px-2.5 text-[13px] font-medium text-ui-ink">
      {state === 'open' ? <span aria-hidden="true" className="size-2 rounded-full bg-ui-ink" />
        : state === 'reviewed' ? <span aria-hidden="true" className="h-2 w-3 -translate-y-px -rotate-45 border-b-2 border-l-2 border-ui-ink" />
          : <span aria-hidden="true" className="size-2.5 rounded-full border border-dashed border-ui-graphite" />}
      {label}
    </span>
  );
}

/**
 * Flagged orders (design v5; was Rules): the orders that met one of FillScore's fixed rules. App polish (2026-12-23): each rule is
 * explained once above the list with how many orders met it, so a row carries only what differs: which order, which rule, what it cost.
 * A row opens the order's receipt. Signed-in accounts get the review actions; a demo account is read-only. Every number comes from GET
 * /api/audit/exceptions. Without enough measured orders for a threshold rule, the page says what is missing and the number needed.
 */
export default function RulesView({ query, readOnly, request }: Props) {
  const [showDismissed, setShowDismissed] = useState(false);
  const [rule, setRule] = useState<string | null>(null);         // the list holds only the orders that met this rule; the server cuts it
  const filters = { ...(showDismissed ? { includeDismissed: '1' } : {}), ...(rule ? { rule } : {}) };
  const [served, reload] = useServed(request, withParams('/audit/exceptions', query, filters));
  const [held, setHeld] = useState<QueueApi | null>(null);
  const [more, setMore] = useState<{ of: QueueApi; items: QueueItemApi[] } | null>(null);   // the pages after the first, appended by "Show more"
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ orderId: string; symbol: string; origin: DOMRect | null } | null>(null);
  const [open, setOpen] = useState(false);

  const answer = served.state === 'ready' ? (served.body as QueueApi) : null;
  if (answer && answer !== held) setHeld(answer);                // the list on screen stays, dimmed, while a changed one loads
  const first = answer ?? (served.state === 'loading' ? held : null);
  const added = more && more.of === first ? more.items : [];
  const loaded = first ? first.items.length + added.length : 0;

  const showMore = async () => {
    if (!first || loadingMore) return;
    setLoadingMore(true); setFailed(null);
    try {
      const r = await request(withParams('/audit/exceptions', query, { ...filters, offset: String(loaded) }));
      if (r.status === 200) setMore({ of: first, items: [...added, ...(r.body as QueueApi).items] });
      else setFailed('The next orders could not be loaded.');
    } catch { setFailed('The next orders could not be loaded.'); } finally { setLoadingMore(false); }
  };

  const setState = async (orderId: string, symbol: string, state: string) => {
    setFailed(null);
    const r = await request(withParams(`/audit/exceptions/${encodeURIComponent(orderId)}`, query, { symbol }), { method: 'PATCH', body: { state } }).catch(() => null);
    if (r?.status === 200) reload(); else setFailed('The review state was not stored.');
  };
  const pick = (orderId: string, symbol: string, el: HTMLElement) => { setSelected({ orderId, symbol, origin: el.getBoundingClientRect() }); setOpen(true); };

  const q = first ? describeQueue(200, { ...first, items: [...first.items, ...added] }) : null;
  const counts = first?.reviewCounts;
  const facts = first ? ruleFacts(first) : [];
  const fact = facts.find((f) => f.key === rule) ?? null;
  const moreInfo =first ? queueMore(first, loaded) : null;

  return (
    <div data-testid="explain-panel" className="flex flex-col gap-4">
      <Card title={PANEL_COPY.queueTitle} id="flagged"
        sentence={q ? (q.summary ? `${q.summary}${q.items.length ? ' Select an order to open its receipt.' : ''}` : 'No rule was checked.') : served.state === 'error' ? undefined : 'Loading the orders.'}
        info={q?.threshold ? `Orders whose stored measurements met one of the account's rules. ${q.threshold}` : "Orders whose stored measurements met one of the account's rules."}>
        {served.state === 'error' ? <LoadError what="The flagged orders" onRetry={reload} />
          : !q ? (
            <div role="status" aria-label="Loading the flagged orders" className="flex flex-col gap-4">
              <Skeleton className="h-24" />
              <div className="flex flex-col divide-y divide-ui-rule">{Array.from({ length: 8 }, (_, n) => <div key={n} className="flex h-[61px] items-center justify-between"><Skeleton className="h-9 w-52" /><Skeleton className="h-9 w-24" /></div>)}</div>
            </div>
          ) : (
            <div className="fa-refresh flex flex-col gap-4" data-stale={served.state === 'loading' || undefined}>
              {facts.length ? (
                <div className="flex flex-col gap-2">
                  {/* each rule is also the list's filter: pressed, the list holds the orders that met it */}
                  <ul className="grid gap-px overflow-hidden rounded-lg border border-ui-rule bg-ui-rule sm:grid-cols-3" data-testid="rule-facts" aria-label="Filter by rule">
                    {facts.map((f) => (
                      <li key={f.key} className="flex bg-ui-raised">
                        <button type="button" aria-pressed={rule === f.key} disabled={first!.ruleCounts![f.key] === 0} onClick={() => setRule(rule === f.key ? null : f.key)}
                          className={cn('flex w-full flex-col gap-0.5 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 enabled:hover:bg-ui-overlay', rule === f.key && 'bg-ui-overlay shadow-[inset_0_-3px_0_var(--ui-ink)]')}>
                          <span className="text-[24px] leading-8 font-semibold tabular-nums text-ui-ink">{f.count}</span>
                          <span className="flex items-center gap-1.5 text-[14px] font-medium text-ui-ink">{f.key === 'unfilled-cost' ? <PartSwatch part="missed" /> : null}{f.label}</span>
                          <span className="text-[13px] leading-snug text-ui-graphite">{f.meaning}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className={cn('flex flex-wrap items-center gap-x-3 text-[14px] text-ui-ink', !fact && 'text-ui-graphite')}>
                    {fact ? null : <span>Select a rule to list only its orders.</span>}
                    <p role="status" data-testid="rule-filter">{fact ? `${fact.count} of ${first!.total} flagged orders met this rule: ${fact.label}.` : ''}</p>
                    {fact ? <button type="button" onClick={() => setRule(null)} className="font-medium underline decoration-ui-edge underline-offset-4 hover:decoration-current pointer-coarse:min-h-11">Show every rule</button> : null}
                  </div>
                </div>
              ) : null}
              {q.kind === 'insufficient' && q.note ? (
                <p className="text-[14px] text-ui-ink" data-testid="explain-queue-note">{q.note}{q.threshold ? ` ${q.threshold}` : ''}</p>
              ) : q.note ? <p className="text-[14px] text-ui-graphite" data-testid="explain-queue-note">{q.note}</p> : null}
              {counts && first && first.total > 0 ? (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[14px]">
                  <dl className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Review states">
                    {([['Open', counts.open], ['Reviewed', counts.reviewed], ['Dismissed', counts.dismissed]] as const).map(([label, n]) => (
                      <div key={label} className="flex gap-1.5"><dt className="text-ui-graphite">{label}</dt><dd className="font-medium tabular-nums text-ui-ink">{n}</dd></div>
                    ))}
                  </dl>
                  {counts.dismissed > 0 ? (
                    <label className="inline-flex min-h-8 w-fit items-center gap-2 text-ui-ink pointer-coarse:min-h-11">
                      <input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} className="size-4 accent-[var(--ui-ink)]" /> {PANEL_COPY.showDismissed}
                    </label>
                  ) : null}
                </div>
              ) : null}
              {failed ? <p role="alert" className="text-[14px] text-ui-danger">{failed}</p> : null}
              <div data-testid="explain-queue">
                {q.kind === 'empty' ? (counts && counts.dismissed > 0
                  ? <EmptyState title={fact ? 'Every order that met this rule was dismissed' : 'Every flagged order was dismissed'}>Select “{PANEL_COPY.showDismissed}” to list them.</EmptyState>
                  : <EmptyState title="No order met a rule">Every measured order was checked against the rules above.</EmptyState>
                ) : q.items.length > 0 && (
                  <ul className="border-t border-ui-rule" onKeyDown={(e) => moveButtonFocus(e, '[data-row]')}>
                    {q.items.map((i) => (
                      <li key={`${i.symbol}:${i.orderId}`} data-testid="explain-item"
                        className="group relative flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-ui-rule py-2.5 hover:bg-ui-overlay sm:flex-nowrap sm:px-2">
                        {/* the whole row is the button (its ::after covers the row); the review buttons sit above it */}
                        <button type="button" onClick={(e) => pick(i.orderId, i.symbol, e.currentTarget.closest('li') ?? e.currentTarget)} data-row
                          className="min-w-0 flex-1 basis-40 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--ui-focus)]">
                          <span className="block text-[15px] font-medium text-ui-ink">{i.title}</span>
                          <span className="block truncate text-[13px] text-ui-graphite">{i.placedAt ? `${textTime(i.placedAt)}` : ''}<span className="max-sm:hidden">{i.placedAt ? ', ' : ''}{i.orderId}</span></span>
                          <span className="block text-[13px] text-ui-graphite lg:hidden">{i.ruleLabels.join('; ')}</span>
                        </button>
                        <span className="w-[13rem] shrink-0 text-[14px] text-ui-ink max-lg:hidden">{i.ruleLabels.join('; ')}{i.detail ? <span className="block text-[12px] leading-4 text-ui-graphite">{i.detail}</span> : null}</span>
                        <span className="shrink-0 text-right sm:w-[10rem]">
                          <span className="block text-[15px] font-semibold tabular-nums text-ui-ink">{i.usd}</span>
                          <span className="flex items-center justify-end gap-1.5 text-[13px] tabular-nums text-ui-graphite">{i.unfilled ? <><PartSwatch part="missed" /><span className="max-sm:hidden">modelled, </span></> : null}{i.bps}</span>
                        </span>
                        {readOnly ? null : (
                          <span className="relative z-10 flex flex-wrap items-center gap-2 max-sm:order-last max-sm:w-full">
                            <StateMark state={i.state} label={i.stateLabel} />
                            {nextStates(i.state, readOnly).map(([s, label]) => (
                              <Button key={s} size="sm" variant="secondary" onClick={() => void setState(i.orderId, i.symbol, s)}>{label}</Button>
                            ))}
                          </span>
                        )}
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ui-graphite transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                      </li>
                    ))}
                  </ul>
                )}
                {moreInfo && (
                  <div className="pt-4"><Button variant="secondary" size="sm" onClick={() => void showMore()} disabled={loadingMore}>{loadingMore ? 'Loading the next orders' : moreInfo.label}</Button></div>
                )}
              </div>
              <p className="text-[12px] text-ui-graphite">Measured against Binance public trades.</p>
            </div>
          )}
      </Card>

      {selected && <OrderReplay open={open} onOpenChange={setOpen} orderId={selected.orderId} symbol={selected.symbol} origin={selected.origin} query={query} request={request}
        demo={readOnly} evidenceHref={readOnly ? undefined : withParams('/app/reports', query, {})} />}
    </div>
  );
}
