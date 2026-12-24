'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { track } from '../lib/track';
import { useToast } from '../ui/Toast';
import { exactTitle, formatSignedBps, formatUsd } from '../ui/format';
import { Fig } from '../ui/Fig';
import { BARS_NOTE, CHART_NOTE, costTermsState, FILLS_HEADING, GLOSS, glossNotes, NO_FILLS, PRINTS_LEGEND, costLineLabel, expectedLine, receiptCostLines, unfilledLineNote } from './receiptCopy';
import { InfoTip, LoadError, PartSwatch, Skeleton } from '../ui/blocks';
import type { StripKey } from './costStrip';
import { textTime } from '../lib/format';
import { voice } from '../lib/voice';
import { bars, barsWidth, canonicalJson, sha256Hex } from '../ui/hash';
import { describeReplay, type ReplayApi } from './explainView';
import dynamic from 'next/dynamic';
const PricePrintsChart = dynamic(() => import('../ui/charts/AppCharts').then((m) => m.PricePrintsChart), { ssr: false, loading: () => <div className="h-[280px]" aria-hidden="true" /> });
import { chartSourceLine, parsePrintsWindow } from './printsTape';
import { formatUtc, statusLabel, withParams, type OrderRow } from './ordersTable';

/** The receipt's top-level cost lines and the cost colour each one carries. */
const PART_OF: Record<string, StripKey> = { execution: 'execution', unfilled: 'missed', fees: 'fees' };

type Json = { status: number; body: unknown };
type ReplayOrder = { orderId?: string; symbol?: string; side?: string | null; type?: string | null; orderType?: string | null; status?: string | null;
  quantity?: number | null; executedQuantity?: number | null; createdAt?: string | null };
type ReplayBody = Omit<ReplayApi, 'decomposition'> & { prints?: unknown; order?: ReplayOrder; decomposition: Array<ReplayApi['decomposition'][number] & { key?: string }> };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  /** The order's symbol. '' = the order is not in the account's list, so nothing is asked; undefined = not known yet (an id named by an Ask
   *  answer): the order is asked for by its id alone and its own symbol is shown. */
  symbol?: string;
  /** `?userId=demo-...` for a demo account, '' for a signed-in one. */
  query: string;
  request: (path: string, init?: { method?: string; body?: unknown }) => Promise<Json>;
  row?: OrderRow;
  /** Demo accounts print "synthetic trader, real prices" on the receipt. */
  demo?: boolean;
  /** Link of the account's Evidence section (the signed packs). */
  evidenceHref?: string;
  onCloseAutoFocus?: (e: Event) => void;
  /** Design v3.1: the clicked bar's or row's rectangle; on a desktop the receipt grows out of it (shared-element transition). */
  origin?: DOMRect | null;
}

const fmtNum = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 8 }) : 'not recorded');
const hms = (iso: string | number) => new Date(iso).toISOString().slice(11, 19);

/** A cost line's value as printed: the measured figure, or NOT COMPUTED. Never a zero standing in for a missing value. */
const cell = (v: number | null | undefined, f: (n: number) => string) => (typeof v === 'number' && Number.isFinite(v) ? f(v) : 'NOT COMPUTED');

/**
 * Design v3 fixes B3: no chart. The replay payload carries the order's fills and the source file of the public prints
 * (name and SHA-256), not the prints, and the server cannot read them without new storage or a download at request
 * time; a plot of the fills alone would be near-empty, so the receipt lists the fills and says where the prints are.
 */
function PrintsNote({ body }: { body: ReplayBody }) {
  if (!body.fills.length) return <p className="g">{NO_FILLS}</p>;
  // Step 5 (fourth order): a demo order's payload carries its window of prints, drawn above; the note then explains the marks.
  // A real account's payload has no `prints`, and its receipt keeps this line.
  if (parsePrintsWindow(body.prints)) return <p className="g mt-1 text-[12px]" data-testid="receipt-prints-note">{PRINTS_LEGEND}</p>;
  return <p className="g mt-1 text-[12px]" data-testid="receipt-prints-note">{CHART_NOTE}</p>;
}

/** The receipt's printed NOTES fold (design v3.1): a mono button with aria-expanded; the lines stay in the document. */
function ReceiptNotes({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 border-t border-dashed border-ui-ink pt-2" data-testid="receipt-notes">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="fs-r-fold">
        <span aria-hidden="true">{open ? '−' : '+'}</span> NOTES ({count})
      </button>
      <div hidden={!open}>{children}</div>
    </div>
  );
}

function ReceiptBody({ orderId, symbol: asked, query, request, row, demo, evidenceHref, onClose, Title, Description }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & {
  onClose: () => void; Title: React.ElementType; Description: React.ElementType;
}) {
  const key = `${asked ?? ''}:${orderId}`;
  const [replay, setReplay] = useState<{ key: string; res: Json } | null>(null);
  const [hash, setHash] = useState<{ key: string; hex: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();
  const who = voice(!!demo);

  useEffect(() => {
    if (asked === '') return;  // an order that is not in the account's list has no replay to fetch
    let live = true;   // an answer for an order that was closed or replaced is dropped
    track('replay_open');
    request(withParams(`/audit/orders/${encodeURIComponent(orderId)}/replay`, query, asked ? { symbol: asked } : {}))
      .catch((): Json => ({ status: 500, body: null }))
      .then((res) => { if (live) setReplay({ key, res }); });
    return () => { live = false; };
  }, [request, query, orderId, asked, key, attempt]);
  const retry = () => { setReplay(null); setAttempt((n) => n + 1); };

  const res: Json | null = asked === '' ? { status: 404, body: null } : replay && replay.key === key ? replay.res : null;
  const view = res ? describeReplay(res.status, res.body) : null;
  const body = res && res.status === 200 ? (res.body as ReplayBody) : null;

  // the receipt's hash line: SHA-256 of the order record as the replay returned it (canonical JSON)
  useEffect(() => {
    if (!body?.order) return;
    let live = true;
    void sha256Hex(canonicalJson(body.order)).then((hex) => { if (live) setHash({ key, hex }); });
    return () => { live = false; };
  }, [body, key]);
  const hex = hash && hash.key === key ? hash.hex : null;
  const b = useMemo(() => (hex ? bars(hex) : []), [hex]);

  const o = body?.order;
  const symbol = asked ?? o?.symbol ?? '';
  const type = (row && row.type !== 'Not recorded' ? row.type : (o?.type ?? o?.orderType ?? '')).toUpperCase();
  const side = (row?.side ?? o?.side ?? '').toUpperCase();
  // an order with no fills did not trade: only its unfilled (modelled) line is printed, not a table of zero lines (live-site fixes, step 6)
  const lines = body ? receiptCostLines(body.decomposition.filter((d) => d.key !== 'total' && d.label !== 'Total'), body.fills.length > 0) : [];
  const total = body?.decomposition.find((d) => d.key === 'total' || d.label === 'Total');
  const ec = body?.expectedCost;
  const unfilledNote = unfilledLineNote(lines.find((d) => d.key === 'unfilled')?.usd);
  const copy = () => {
    void navigator.clipboard?.writeText(orderId).catch(() => {});
    toast.show({ title: 'Order id copied', detail: orderId });
  };

  // the stored public trades around the order, when the order has them (a demo's; a real account's payload has none)
  const pw = body && body.fills.length ? parsePrintsWindow(body.prints) : null;
  const sentence = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');
  const title = [symbol, [sentence(side), type.toLowerCase()].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || 'Order receipt';
  // the answer to "what did it cost" is in the header from the first frame: the row's served cost, then the receipt's own total
  const headCost = typeof total?.usd === 'number' && Number.isFinite(total.usd) ? total.usd : !body ? (row?.cost?.usd ?? null) : null;
  const status = o?.status ?? row?.status ?? null;
  const placed = o?.createdAt ?? row?.when;
  // a demo order that traded has its public trades: their place is kept while the receipt loads, so the sheet does not rearrange
  const chartComing = !view && !!demo && (row?.fills ?? 0) > 0;

  return (
    <div data-testid="explain-replay" className="fs-sheet-inner">
      <header className="fs-sheet-head">
        <div className="min-w-0 flex-1">
          <Title asChild><h2 className="truncate text-[18px] leading-tight font-semibold text-ui-ink">{title}</h2></Title>
          {placed || status ? <p className="truncate text-[13px] text-ui-graphite">{[status ? statusLabel(status) : null, placed ? textTime(placed) : null].filter(Boolean).join(', ')}</p> : null}
        </div>
        {headCost !== null ? <p className="shrink-0 text-right leading-tight" data-testid="receipt-head-cost"><span className="block text-[20px] font-semibold tabular-nums text-ui-ink">{formatUsd(headCost)}</span><span className="block text-[12px] text-ui-graphite">total cost</span></p> : null}
        <button type="button" className="fs-sheet-x" onClick={onClose} aria-label="Close receipt"><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="fs-sheet-scroll">
      <div className="fs-sheet-cols" data-chart={pw || chartComing ? 'yes' : 'no'}>
      <div className="fs-sheet-paper">
      <div className="fs-receipt">
      <p className="fs-r-title">FillScore</p>
      <p className="c">AUDIT RECEIPT</p>
      <Description className="c g">{demo ? 'SYNTHETIC TRADER, REAL PRICES' : 'YOUR EXCHANGE DATA, READ-ONLY KEY'}</Description>
      <hr />
      <dl className="kv">
        <dt className="g">ORDER</dt><dd>{orderId}</dd>
        <dt className="g">MARKET</dt><dd>{symbol} {side} {type}</dd>
        <dt className="g">PLACED</dt><dd>{o?.createdAt ? `${formatUtc(o.createdAt)} UTC` : row?.placedAt ? `${formatUtc(row.placedAt)} UTC` : row?.firstFill ? `${formatUtc(row.firstFill)} UTC (first fill)` : 'not recorded'}</dd>
        {o ? <><dt className="g">STATUS</dt><dd>{o.status ?? 'not recorded'}, {fmtNum(o.executedQuantity)} of {fmtNum(o.quantity)}</dd></> : null}
      </dl>
      {!view ? (
        <div role="status" aria-label="Loading the receipt" className="mt-6 flex flex-col gap-3">
          <Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" />
          <Skeleton className="mt-4 h-4 w-24" />{[0, 1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-4 w-full" />)}
          <Skeleton className="mt-4 h-8 w-full" />
        </div>
      ) : view.error ? (
        <div className="mt-5 font-ui">
          {res && res.status !== 404 ? <LoadError what="The receipt" onRetry={retry} /> : <p role="status">{view.error}</p>}
        </div>
      ) : body && (
        <>
          <p className="sec">{FILLS_HEADING}</p>
          {body.fills.length ? (
            <div className="fs-fills">
              {body.fills.map((f, i) => (
                <div key={`${f.time}:${i}`} className="contents">
                  <span>{hms(f.time)}</span><span>{fmtNum(f.quantity)} @ {fmtNum(f.price)}</span>
                  <span className="num">fee {f.feeUsd === null ? 'not computed' : formatUsd(f.feeUsd)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {body.fills.length ? null : <PrintsNote body={body} />}
          <p className="sec">COSTS</p>
          {lines.length ? (
            <div className="fs-lines">
              {lines.map((d) => (
                <div key={`${d.label}:${d.source.field}`} className="contents">
                  {/* the part's colour, the same as on Home and Costs; hollow when the part had no positive cost */}
                  <span>{d.key && PART_OF[d.key] ? <PartSwatch part={PART_OF[d.key]} hollow={!(typeof d.usd === 'number' && d.usd > 0)} /> : null}</span>
                  <span className={d.partOf ? 'lab sub' : 'lab'} title={`Source field: ${String(d.source.field)}`}><span className="t">{costLineLabel(d)}</span>
                    {/* design v5 step 7 (decision (c)): the two measured parts carry their gloss as an info button; it opens above the sheet (z 90) */}
                    {d.key === 'spread' || d.key === 'impactTiming' ? <span className="-my-2 ml-1 self-center"><InfoTip label={costLineLabel(d)} text={d.key === 'spread' ? GLOSS.spread : GLOSS.impactTiming} className="z-[90]" /></span> : null}
                  </span>
                  <span className="num g"><Fig text={cell(d.bps, formatSignedBps)} exact={exactTitle(d.bps, 'bps')} /></span><span className="num"><Fig text={cell(d.usd, formatUsd)} exact={exactTitle(d.usd, 'usd')} /></span>
                </div>
              ))}
            </div>
          ) : <p className="g" data-testid="receipt-no-cost">{costTermsState(view.notes)}</p>}
          <div className="fs-perf" aria-hidden="true" />
          {typeof total?.usd !== 'number' || !Number.isFinite(total.usd) ? (
            <div className="fs-totalline"><span className="k">TOTAL</span><span className="nc">NOT COMPUTED</span></div>
          ) : <div className="fs-totalline"><span className="k">TOTAL</span><span className="b"><Fig text={cell(total?.bps, formatSignedBps)} exact={exactTitle(total?.bps, 'bps')} /></span><span className="u"><Fig text={cell(total?.usd, formatUsd)} exact={exactTitle(total?.usd, 'usd')} /></span></div>}
          {/* design v3.1: the footnotes (prints, expected cost, notes, sources, the record's hash) fold into NOTES; the
              total, NOT COMPUTED and the signature stamp are never folded */}
          <ReceiptNotes count={glossNotes().length + (body.fills.length ? 1 : 0) + (ec ? 1 : 0) + (unfilledNote ? 1 : 0) + view.notes.length + view.sources.length + 1}>
            {glossNotes().map((g) => <p key={g} className="g mt-1" data-testid="receipt-gloss">{g}</p>)}
            {body.fills.length ? <PrintsNote body={body} /> : null}
            {unfilledNote ? <p className="g mt-1.5" data-testid="receipt-unfilled-note">{unfilledNote}</p> : null}
            {ec ? <p className="g mt-1.5">{expectedLine(ec)}</p> : null}
            {view.notes.map((n) => <p key={n} className="g mt-1">{n}</p>)}
            {view.sources.map((s) => (
              <p key={s.hash + s.label} className="g mt-1 text-[12px] [overflow-wrap:anywhere]">
                SOURCE {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-ui-ink">{s.label}</a> : s.label}, SHA-256 {s.hash}
              </p>
            ))}
            <p className="g mt-1 text-[12px] leading-[1.35] [overflow-wrap:anywhere]">{hex ?? (o ? 'HASHING' : 'NO ORDER RECORD')}<br />{BARS_NOTE}</p>
          </ReceiptNotes>
          {/* below 400 px the bars and the stamp stack, so neither squeezes the other (break-ui, 2026-11-21) */}
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 max-[400px]:grid-cols-1">
            <div className="min-w-0">
              {b.length ? (
                <svg className="fs-bars" viewBox={`0 0 ${barsWidth(b) || 1} 10`} preserveAspectRatio="none" aria-hidden="true">
                  {b.map((r, i) => <rect key={i} x={r.x} y={0} width={r.w} height={10} />)}
                </svg>
              ) : null}
            </div>
            <div className="c">
              {/* only a real account has signed evidence packs; a demo receipt says why there is no signature */}
              {evidenceHref ? <a className="fs-word-stamp" href={evidenceHref}>SIGNED<small>in the evidence pack</small></a>
                : demo ? <span className="fs-word-stamp" data-tone="ink">NOT SIGNED<small>demo: nothing of yours to sign</small></span> : null}
              <div className="fs-r-actions"><button type="button" onClick={copy}>Copy order id</button></div>
            </div>
          </div>
        </>
      )}
      </div>
      <div className="fs-torn-bottom" aria-hidden="true" />
      </div>
      {pw && body ? (
        // design v5 (PROPOSAL §6, D4): a Recharts chart of the stored public trades around the order, the fills marked, beside the receipt
        <section className="fs-sheet-chart" aria-labelledby="receipt-chart-title">
          <h3 id="receipt-chart-title" className="text-[16px] font-semibold text-ui-ink">Public trades around this order</h3>
          <p className="mb-2 mt-1 text-[14px] text-ui-graphite">Each mark is a trade on Binance around the order; {who.fills} are the diamonds.</p>
          <PricePrintsChart placedMs={o?.createdAt ? Date.parse(o.createdAt) : pw.arrivalMs} quote={/(USDT|USDC|FDUSD|BUSD|BTC|ETH|BNB)$/.exec(symbol)?.[1] ?? ''}
            trades={pw.prints.map((r) => ({ t: r[1], price: r[2], qty: r[3], side: r[4] === 0 ? 'buyer' as const : 'seller' as const }))}
            fills={body.fills.map((f) => ({ t: new Date(f.time).getTime(), price: f.price, qty: f.quantity }))}
            source={chartSourceLine(pw)} fillName={who.fill} />
        </section>
      ) : chartComing ? <div className="fs-sheet-chart"><Skeleton className="h-6 w-56" /><Skeleton className="mt-4 h-[280px] w-full" /></div> : null}
      </div>
      </div>
    </div>
  );
}


/**
 * The order's receipt as the v5 sheet (design v5, PROPOSAL §3.3 and §5). Desktop: a side sheet from the right with the title
 * "<SYMBOL> · <side> <type>", the printed receipt and the chart of the public trades side by side. Phone: the same sheet,
 * full screen, the chart under the receipt. One Radix Dialog for both (focus trap, Escape, focus return). Every figure comes
 * from the replay API. `origin` is the clicked row's rectangle: the sheet opens out of that row's strip of the screen (a clip, paper.css),
 * so the reader sees which order became the receipt. Without one it slides in from the right.
 */
export function OrderReplay({ open, onOpenChange, onCloseAutoFocus, origin, ...rest }: Props) {
  const close = () => onOpenChange(false);
  const from = origin ? { '--row-top': `${Math.round(origin.top)}px`, '--row-bottom': `${Math.round(origin.bottom)}px` } as CSSProperties : undefined;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fs-r-overlay" />
        <Dialog.Content className="fs-sheet" data-from={origin ? 'row' : undefined} style={from} onCloseAutoFocus={onCloseAutoFocus}>
          {open ? <ReceiptBody {...rest} onClose={close} Title={Dialog.Title} Description={Dialog.Description} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
