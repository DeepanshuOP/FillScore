'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createColumnHelper, flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState, type VisibilityState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown, Columns3, Search } from 'lucide-react';
import { cn } from '../../lib/utils';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSearchParams } from 'next/navigation';
import { Card, LoadError, PartSwatch, Skeleton } from '../ui/blocks';
import { useServed } from './useServed';
import { SavedViews } from '../components/SavedViews';
import { viewParamsOf } from '../lib/savedViews';
import { periodFromParams } from '../lib/period';
import { moveRowFocus } from '../lib/rowKeys';
import { FilterChip } from '../ui/FilterChip';
import { Segmented } from '../ui/Segmented';
import { symbolChoices } from '../trades/symbolChoices';
import { EmptyState } from '../ui/EmptyState';
import { BPS_GLOSS } from './costsView';
import { Button, buttonClass } from '../ui/Button';
import { OrderReplay } from './OrderReplay';
import { countsLine, defaultOrderColumns, FEE_PENDING, feesCell, feesTitle, formatUtc, isUnfilled, ledgerRows, notionalCell, orderCountsOf, statusLabel, withParams, type OrderCounts, type OrderRow } from './ordersTable';
import { bps as fmtBps, money } from '../lib/format';
import { FEE_LINE, GLOSS } from './receiptCopy';

type Json = { status: number; body: unknown };
interface Props {
  /** `?userId=demo-...` for a demo account, '' for a signed-in one. */
  query: string;
  mode: 'demo' | 'real';
  auth: { accessToken: string | null | undefined; refreshAccessToken: unknown };
  request: (path: string, init?: { method?: string; body?: unknown }) => Promise<Json>;
  openOrderId: string | null;
}

const PAGE = 50;
/** The phone's sorts, as `<column>:<direction>` of the table's own columns. An order without a cost is last in every cost order. */
const SORTS: Array<[string, string]> = [['when:desc', 'Newest first'], ['when:asc', 'Oldest first'], ['cost:desc', 'Highest cost first'], ['cost:asc', 'Lowest cost first'],
  ['costBps:desc', 'Highest cost in bps first']];
const NO_COUNTS: OrderCounts = { orders: 0, withFills: 0, fills: 0, unrecorded: 0 };
const col = createColumnHelper<OrderRow>();
const NUM = 'text-right tabular-nums';

const fmtQty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 8 });
const muted = (t: string) => <span className="text-ui-graphite">{t}</span>;

/**
 * The columns (design v5, PROPOSAL §3.3): the measure that matters is a default column, so Cost ($) and Cost (bps) show at once;
 * headers are sentence case at 13 px. A demo's fee column says "published rate" in its header, because no market data checks it.
 * An unfilled order's cost reads "modelled, not paid"; an order with no fills has no maker share and says "No fills".
 */
function makeColumns(demo: boolean) {
  return [
    col.accessor((r) => Date.parse(r.when) || 0, { id: 'when', header: 'Placed (UTC)', meta: { label: 'Placed' }, cell: (c) => <span>{formatUtc(c.row.original.when)}</span> }),
    col.accessor('symbol', { header: 'Symbol', meta: { label: 'Symbol' }, cell: (c) => <span className="text-ui-ink">{c.getValue()}</span> }),
    col.accessor('side', { header: 'Side', meta: { label: 'Side' }, cell: (c) => (c.getValue() === 'BUY' ? 'Buy' : 'Sell') }),
    col.accessor('type', { header: 'Type', meta: { label: 'Type' }, cell: (c) => (c.getValue() === 'Not recorded' ? muted('Not recorded') : c.getValue()) }),
    col.accessor((r) => statusLabel(r.status), { id: 'status', header: 'Status', meta: { label: 'Status' },
      cell: (c) => (c.row.original.fills === 0 || c.row.original.status === null ? muted(c.getValue()) : c.getValue()) }),
    col.accessor((r) => r.orderId || r.key, { id: 'orderId', header: 'Order id', meta: { label: 'Order id' },
      cell: (c) => <span className="font-ui-mono text-[13px]">{c.row.original.orderId || 'not recorded'}</span> }),
    // the server's total cost of the order (negative = price improvement)
    col.accessor((r) => r.cost?.usd ?? undefined, { id: 'cost', header: 'Cost ($)', sortUndefined: 'last', meta: { label: 'Cost ($)', numeric: true },
      cell: (c) => {
        const r = c.row.original;
        if (!r.cost) return muted('not computed');
        const unfilled = isUnfilled(r);
        return (
          <span className="font-semibold">{money(r.cost.usd)}{unfilled ? <span className="flex items-center justify-end gap-1.5 text-[12px] leading-none font-normal text-ui-graphite"><PartSwatch part="missed" />modelled, not paid</span> : null}</span>
        );
      } }),
    col.accessor((r) => r.cost?.bps ?? undefined, { id: 'costBps', header: 'Cost (bps)', sortUndefined: 'last', meta: { label: 'Cost (bps)', numeric: true },
      cell: (c) => (c.row.original.cost ? fmtBps(c.row.original.cost.bps) : muted('not computed')) }),
    col.accessor('fills', { header: 'Fills', meta: { label: 'Fills', numeric: true }, cell: (c) => c.getValue() }),
    col.accessor('quantity', { header: 'Quantity', meta: { label: 'Quantity', numeric: true }, cell: (c) => fmtQty(c.getValue()) }),
    col.accessor('notionalUsd', { header: 'Notional', meta: { label: 'Notional', numeric: true }, cell: (c) => notionalCell(c.row.original) }),
    col.accessor((r) => r.feesUsd ?? undefined, { id: 'feesUsd', header: demo ? FEE_LINE : 'Fees', sortUndefined: 'last', meta: { label: demo ? FEE_LINE : 'Fees', numeric: true },
      cell: (c) => { const t = feesCell(c.row.original); return t === null ? <span className="rounded-md border border-dashed border-ui-edge px-1.5 py-0.5 text-ui-graphite" title={FEE_PENDING.title} data-testid="fee-pending">{FEE_PENDING.text}</span> : <span title={feesTitle(c.row.original)}>{t}</span> } }),
    col.accessor((r) => r.makerShare ?? undefined, { id: 'makerShare', header: 'Maker share', sortUndefined: 'last', meta: { label: 'Maker share', numeric: true },
      cell: (c) => (c.row.original.makerShare === null ? muted(c.row.original.fills === 0 ? 'No fills' : 'insufficient data') : `${Math.round(c.row.original.makerShare * 100)}%`) }),
  ];
}

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> { label: string; numeric?: boolean }
}


/** A phone row: the order as a card (time, symbol, side and type on the first lines, the cost on the right). */
function OrderCard({ r, onPick }: { r: OrderRow; onPick: (r: OrderRow, el: HTMLElement) => void }) {
  return (
    <li>
      <button type="button" data-testid="orders-card" disabled={!r.orderId} onClick={(e) => onPick(r, e.currentTarget)}
        className="flex min-h-16 w-full items-center justify-between gap-3 border-b border-ui-rule py-2.5 text-left active:bg-ui-overlay">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-ui-ink">{r.symbol}, {r.side === 'BUY' ? 'buy' : 'sell'} {r.type === 'Not recorded' ? '' : r.type.toLowerCase()}</span>
          <span className="block text-[13px] text-ui-graphite">{formatUtc(r.when)} UTC</span>
          <span className="block text-[13px] text-ui-graphite">{r.fills === 0 ? statusLabel(r.status) : `${fmtQty(r.quantity)} for ${notionalCell(r)}`}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[15px] font-semibold tabular-nums text-ui-ink">{r.cost ? money(r.cost.usd) : 'not computed'}</span>
          <span className="flex items-center justify-end gap-1.5 text-[13px] text-ui-graphite">{r.cost ? (isUnfilled(r) ? <><PartSwatch part="missed" />modelled, not paid</> : fmtBps(r.cost.bps)) : ''}</span>
        </span>
        {r.orderId ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ui-graphite" /> : null}
      </button>
    </li>
  );
}

/** Orders: the fills of the account grouped into orders, sortable and filterable. A row opens the order replay. */
export default function OrdersView({ query, mode, request, openOrderId }: Props) {
  // every stored order, filled or not, and the counts, as the server sent them (GET /audit/orders-ledger)
  const [served, retry] = useServed(request, withParams('/audit/orders-ledger', query));
  const body = served.state === 'ready' ? served.body : null;
  const loaded = useMemo(() => (body ? { rows: ledgerRows(body) ?? [], counts: orderCountsOf(body) ?? NO_COUNTS } : null), [body]);
  // The filters start from the address (`q`, `side`), so a stored view applies by its address, and a change of the period (which remounts this
  // view) keeps them. A change typed in the box is local until a view is stored.
  const sp = useSearchParams();
  const urlQ = sp.get('q') ?? '';
  const urlSide: 'all' | 'BUY' | 'SELL' = sp.get('side') === 'BUY' || sp.get('side') === 'SELL' ? (sp.get('side') as 'BUY' | 'SELL') : 'all';
  const [text, setText] = useState(urlQ);
  const [side, setSide] = useState<'all' | 'BUY' | 'SELL'>(urlSide);
  useEffect(() => { setText(urlQ); setSide(urlSide); }, [urlQ, urlSide]);
  const savedParams = viewParamsOf('orders', { q: text, side }, periodFromParams((k) => sp.get(k)));
  const [sorting, setSorting] = useState<SortingState>([{ id: 'when', desc: true }]);
  const [visibility, setVisibility] = useState<VisibilityState>(() => defaultOrderColumns(typeof window === 'undefined' ? 1440 : window.innerWidth));
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<{ orderId: string; symbol: string; row?: OrderRow; origin?: DOMRect | null } | null>(null);
  const [open, setOpen] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [addressed, setAddressed] = useState(false);
  const columns = useMemo(() => makeColumns(mode === 'demo'), [mode]);

  // The order named in the address opens once, when the rows arrive.
  if (loaded && openOrderId && !addressed) {
    const hit = loaded.rows.find((r) => r.orderId === openOrderId);
    setAddressed(true);
    setSelected(hit ? { orderId: hit.orderId, symbol: hit.symbol, row: hit } : { orderId: openOrderId, symbol: '' });
    setOpen(true);
  }

  const rows = useMemo(() => {
    if (!loaded) return [];
    const needle = text.trim().toLowerCase();
    return loaded.rows.filter((r) => (side === 'all' || r.side === side) && (!needle || r.symbol.toLowerCase().includes(needle) || r.orderId.toLowerCase().includes(needle)));
  }, [loaded, text, side]);
  const filtered = side !== 'all' || text.trim() !== '';
  const clear = () => { setText(''); setSide('all'); setShown(PAGE); };

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows, columns, state: { sorting, columnVisibility: visibility },
    onSortingChange: setSorting, onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getRowId: (r) => r.key,
  });
  const sortKey = sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : '';
  const symbols = useMemo(() => [...new Set(loaded?.rows.map((r) => r.symbol))], [loaded]);
  const sortedRows = table.getRowModel().rows;
  const visible = sortedRows.slice(0, shown);

  const pick = (r: OrderRow, el?: HTMLElement) => {
    if (!r.orderId) return;   // a trade without an order id has no replay
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected({ orderId: r.orderId, symbol: r.symbol, row: r, origin: el ? el.getBoundingClientRect() : null });
    setOpen(true);
  };
  /** The sheet has no trigger, so hand focus back to the row that opened it (keyboard users keep their place). */
  const restoreFocus = (e: Event) => { const el = returnFocus.current; if (el?.isConnected) { e.preventDefault(); el.focus(); } };

  return (
    <div data-testid="orders-view" className="flex flex-col gap-4">
      <Card title="All orders" id="orders" sentence={loaded ? `${countsLine(loaded.counts)}${loaded.rows.length ? ' Select an order to open its receipt.' : ''}` : served.state === 'error' ? undefined : 'Loading the orders.'}
        info={`Sort by a column heading; the Columns menu adds the order id, fills, quantity and maker share. ${GLOSS.makerShare}`}>
        {served.state === 'error' ? <LoadError what="The orders" onRetry={retry} />
          : !loaded ? (
            <div className="flex flex-col gap-3" aria-hidden="true">
              <Skeleton className="h-9 w-full max-w-md" />
              <div className="flex flex-col divide-y divide-ui-rule rounded-lg border border-ui-rule">
                {Array.from({ length: 10 }, (_, n) => <div key={n} className="flex h-11 items-center justify-between gap-6 px-3"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-1/5" /></div>)}
              </div>
            </div>
          ) : loaded.rows.length === 0 ? <EmptyState title="No orders yet">No orders or fills were stored for this account. Connect an exchange and sync to see them here.</EmptyState>
            : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
                    <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ui-graphite" />
                    <input type="search" value={text} onChange={(e) => { setText(e.target.value); setShown(PAGE); }} aria-label="Filter by symbol or order id" placeholder="Symbol or order id"
                      className="h-9 w-full rounded-lg bg-ui-raised pr-3 pl-8 text-[14px] text-ui-ink ring-1 ring-inset ring-ui-edge placeholder:text-ui-graphite pointer-coarse:h-11" />
                  </label>
                  {/* it writes the symbol into the text filter, so there is one filter, and a stored view keeps it as it is */}
                  <FilterChip label="Symbol" value={symbols.includes(text.trim().toUpperCase()) ? text.trim().toUpperCase() : 'ALL'} options={symbolChoices(symbols, 'ALL')}
                    onChange={(v) => { setText(v === 'ALL' ? '' : v); setShown(PAGE); }} />
                  <Segmented label="Side" value={side} onChange={(v) => { setSide(v); setShown(PAGE); }} options={[['all', 'All'], ['BUY', 'Buy'], ['SELL', 'Sell']]} />
                  {/* a phone has cards and no column headings, so the same sort is a list there */}
                  <select aria-label="Sort the orders" value={sortKey} onChange={(e) => { const [id, dir] = e.target.value.split(':'); setSorting([{ id, desc: dir === 'desc' }]); setShown(PAGE); }}
                    className="h-9 min-w-0 rounded-lg bg-ui-raised px-2 text-[14px] font-medium text-ui-ink ring-1 ring-inset ring-ui-edge pointer-coarse:h-11 sm:hidden">
                    {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                    {SORTS.some(([v]) => v === sortKey) ? null : (
                      <option value={sortKey}>{sorting[0] ? `${table.getColumn(sorting[0].id)?.columnDef.meta?.label}, ${sorting[0].desc ? 'descending' : 'ascending'}` : 'As served'}</option>
                    )}
                  </select>
                  <span className="ml-auto flex items-center gap-2">
                  <SavedViews page="orders" current={savedParams} />
                  <DropdownMenu>
                    <DropdownMenuTrigger className={buttonClass('secondary', 'sm', 'max-sm:hidden')}><Columns3 aria-hidden="true" /> Columns</DropdownMenuTrigger>
                    <DropdownMenuContent align="end" data-app>
                      {table.getAllLeafColumns().map((c) => (
                        <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
                          {c.columnDef.meta?.label ?? c.id}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  </span>
                </div>

                <p role="status" className={cn('flex flex-wrap items-center gap-x-3 text-[14px] text-ui-ink', !(filtered && sortedRows.length) && 'sr-only')}>
                  {filtered ? <>{sortedRows.length} of {loaded.rows.length} orders match. {sortedRows.length ? <button type="button" onClick={clear} className="font-medium underline decoration-ui-edge underline-offset-4 hover:decoration-ui-ink pointer-coarse:min-h-11">Clear the filter</button> : null}</> : null}
                </p>
                {sortedRows.length === 0 ? <EmptyState title="No order matches the filter" action={<Button variant="secondary" size="sm" onClick={clear}>Clear the filter</Button>}>{loaded.rows.length} orders are in this period.</EmptyState> : (
                  <>
                    <ul className="sm:hidden" aria-label="Orders">{visible.map((row) => <OrderCard key={row.id} r={row.original} onPick={pick} />)}</ul>
                    <div role="region" aria-label="Orders ledger" tabIndex={0} className="relative max-h-[max(440px,calc(100dvh-340px))] overflow-auto rounded-lg border border-ui-rule max-sm:hidden">
                      <table className="w-full border-collapse text-[14px] text-ui-ink">
                        <thead>
                          {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id}>
                              {hg.headers.map((h) => {
                                const dir = h.column.getIsSorted();
                                const numeric = h.column.columnDef.meta?.numeric;
                                return (
                                  <th key={h.id} scope="col" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                                    className={cn('sticky top-0 z-10 bg-ui-overlay px-3 py-2.5 text-[13px] font-medium whitespace-nowrap text-ui-graphite shadow-[inset_0_-1px_0_var(--ui-rule)]', numeric ? 'text-right' : 'text-left')}>
                                    <button type="button" onClick={h.column.getToggleSortingHandler()}
                                      className={cn('inline-flex items-center gap-1 hover:text-ui-ink', numeric && 'flex-row-reverse', dir && 'text-ui-ink')}>
                                      {flexRender(h.column.columnDef.header, h.getContext())}
                                      {dir === 'asc' ? <ArrowUp aria-hidden="true" className="size-3.5" /> : dir === 'desc' ? <ArrowDown aria-hidden="true" className="size-3.5" /> : <ChevronsUpDown aria-hidden="true" className="size-3.5 opacity-60" />}
                                    </button>
                                  </th>
                                );
                              })}
                              <th scope="col" className="sticky top-0 z-10 bg-ui-overlay shadow-[inset_0_-1px_0_var(--ui-rule)]"><span className="sr-only">Receipt</span></th>
                            </tr>
                          ))}
                        </thead>
                        <tbody>
                          {visible.map((row) => (
                            <tr key={row.id} data-testid="orders-row" tabIndex={row.original.orderId ? 0 : undefined}
                              onClick={(e) => pick(row.original, e.currentTarget)}
                              onKeyDown={(e) => { if (moveRowFocus(e)) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(row.original, e.currentTarget); } }}
                              className={cn('group h-11 border-t border-ui-rule focus-visible:outline-2 focus-visible:-outline-offset-2', row.original.orderId && 'cursor-pointer hover:bg-ui-overlay', selected?.row?.key === row.id && 'bg-ui-overlay')}>
                              {row.getVisibleCells().map((cell) => (
                                <td key={cell.id} className={cn('px-3 py-1.5 whitespace-nowrap tabular-nums', cell.column.columnDef.meta?.numeric ? NUM : 'text-left')}>
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </td>
                              ))}
                              <td className="w-8 pr-2">{row.original.orderId ? <ChevronRight aria-hidden="true" className="ml-auto size-4 text-ui-graphite transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" /> : null}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {sortedRows.length > shown && (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] text-ui-graphite">Showing {shown} of {sortedRows.length} orders.</p>
                    <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + PAGE)}>Show {PAGE} more</Button>
                  </div>
                )}
                <p className="text-[12px] leading-relaxed text-ui-graphite">Measured against Binance public trades. <span data-testid="bps-gloss">{BPS_GLOSS}</span></p>
              </div>
            )}
      </Card>

      {selected && (
        <OrderReplay open={open} onOpenChange={setOpen} onCloseAutoFocus={restoreFocus} orderId={selected.orderId} symbol={selected.symbol} query={query} request={request} row={selected.row} origin={selected.origin}
          demo={mode === 'demo'} evidenceHref={mode === 'real' ? withParams('/app/reports', query, {}) : undefined} />
      )}
    </div>
  );
}
