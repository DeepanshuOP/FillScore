'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AppPage } from '../components/appshell/shellContext';
import { HeaderAction } from '../components/appshell/HeaderAction';
import { viewHref, type View } from '../components/shell/nav';
import dynamic from 'next/dynamic';
import ConnectPrompt from '../components/ConnectPrompt';
import { RANK_LEVEL_PERCENT, RANK_MIN_ORDERS } from '../utils/rankConstants';
import { useAuth } from '../context/AuthContext';
import { authFetch } from '../lib/authFetch';
import { apiBase } from '../lib/apiBase';
import { downloadReport } from '../lib/downloads';
import { track } from '../lib/track';
import { resolveIdentityState } from '../utils/identityResolver';
import { buildQuery } from '../utils/queryBuilder';
import { formatPeriodLabel, monthLabel } from '../utils/periodLabel';
import { joinQuery, periodFromParams, periodQuery, periodWords } from '../lib/period';
import { Banner } from '../ui/Banner';
import { Button } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { buildComponentCards, type ComponentMeans } from './componentCards';
import { skippedNotice, type SkippedTrades } from './skipped';
import { type CurrentFigures } from './headerStats';
import { describeHeadline, gradeView, scopeFacts } from './headline';
import { DEMO_NOTE, type V2Response } from './scoreV2';
import { CostsView } from './CostsView';
import { CostliestOrders } from './CostliestOrders';
import { CoveragePanel } from './CoveragePanel';
import { CostLead } from './CostLead';
import { HomeCostByDay } from './CostByDay';
import { GradesCard } from './GradesCard';
import { Card, Skeleton } from '../ui/blocks';
import { AskHome } from './AskHome';
import { OnboardingChecklist } from './OnboardingChecklist';
import { homeDescription } from './homeCopy';
import { orderCountsOf, type OrderRow } from './ordersTable';
import SyncFreshness from './SyncFreshness';
import ScoreRecord from './ScoreRecord';
import { EvidencePanel } from '../components/EvidencePanel';
import type { DemoInitial } from './demoInitial';

// Design v2: only the overview ships with the page; each other section (and its table, chart or drawer code) loads when opened.
// These four are rendered on the server and take no `loading`: `loading` puts a <Suspense> around the section, and React sends a large
// boundary as a hidden second copy of it (orders of 2026-12-18, item 0.1; e2e/single-copy.spec.ts).
const OrdersView = dynamic(() => import('./OrdersView'));
// design v3.1: a bar of the overview's month tape opens its receipt in place (the same receipt as the Orders ledger)
const OrderReplay = dynamic(() => import('./OrderReplay').then((m) => m.OrderReplay));
const RulesView = dynamic(() => import('./RulesView'));
const RankingsView = dynamic(() => import('./RankingsView'));
const AgentCouncil = dynamic(() => import('../components/AgentCouncil'));
// ScoreRecord and EvidencePanel are small and are the whole of the Reports page, so they ship with the page: a placeholder of another
// height shifted the cards below it when they loaded (layout shift found in the design v5 audit, step 8).

interface AuditSummary {
  userId: string;
  period: { start: string; end: string };
  exchange: string;
  totalTrades: number;
  totalNotional: number;
  avgFillScore: number;
  fillGrade: string;
  breakdown: { avgSlippageBps: number; makerRatio: number; bestHour: number; bestSymbol: string; worstSymbol: string; componentMeans?: ComponentMeans | null };
  skippedTrades?: SkippedTrades;
  /** False for a rebuilt demo: its trades carry no per-trade v1 fields (decision 11). Absent in old responses = true. */
  v1Computed?: boolean;
  /** Present for a rebuilt demo: figures from its current fills and orders (the stored audit describes the earlier trades). */
  current?: CurrentFigures;
}

const ML_URL = process.env.NEXT_PUBLIC_ML_URL ?? 'http://localhost:8000';
const VENUES: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', multi: 'Several venues' };

const CARD_FRAME = 'flex flex-col gap-3 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui sm:p-6';
/** The page's shape while its first figures load: a lead card and, on Home and Costs, the two cards under it. */
function Loading({ view }: { view: View }) {
  const pair = view === 'home' || view === 'costs';
  return (
    <div role="status" aria-label="Loading the audit" className="flex flex-col gap-4">
      <span className="sr-only">Loading the audit.</span>
      <div className={CARD_FRAME}><Skeleton className="h-5 w-32" /><Skeleton className="h-12 w-52" /><Skeleton className={pair ? 'h-52' : 'h-80'} /></div>
      {pair ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={CARD_FRAME}><Skeleton className="h-5 w-40" /><Skeleton className="h-64" /></div>
          <div className={CARD_FRAME}><Skeleton className="h-5 w-24" /><Skeleton className="h-64" /></div>
        </div>
      ) : null}
    </div>
  );
}

/** The "How it's measured" side sheet (opened from the header's "⋯" menu): the explanations the page keeps out of its way. */
function MethodSheet({ isDemo, open, onOpenChange }: { isDemo: boolean; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent data-app className="w-full overflow-y-auto bg-ui-raised sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="text-lg tracking-[-0.015em]">How this audit was measured</SheetTitle>
          <SheetDescription>Every figure comes from deterministic code over stored measurements.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-8 text-[13px] leading-5 text-ui-graphite">
          <p><span className="font-medium text-ui-ink">Each fill</span> was compared with the exchange&rsquo;s public prints in the seconds before it: the spread paid, the price impact and timing, the cost of the unfilled part of each order, and the fees against the account&rsquo;s own rates.</p>
          <p><span className="font-medium text-ui-ink">Measured, insufficient data, not computed.</span> A measured value carries a solid square. &ldquo;Insufficient data&rdquo; (a hollow diamond) means the sample was too small or market data was missing; no estimate is shown. &ldquo;Not computed for this data&rdquo; means the view does not exist for these records.</p>
          <p><span className="font-medium text-ui-ink">Against the cost estimate</span> compares market orders with a fitted model of what an order of the same size cost in the hour before. The interval is a bootstrap over the account&rsquo;s orders.</p>
          <p><span className="font-medium text-ui-ink">Comparisons</span> rank a group only with at least {RANK_MIN_ORDERS} orders; groups whose intervals overlap share a rank.</p>
          {isDemo ? <p><span className="font-medium text-ui-ink">Demo accounts.</span> {DEMO_NOTE}</p> : null}
          <p>Explanations written by a language model never add a number: every number in them is checked against the audit first.</p>
          <Link href="/methodology" className="text-ui-ink">The full methodology</Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DashboardContent({ view, initial }: { view: View; initial?: DemoInitial | null }) {
  // `initial` (design v5 step 7): a demo account's first figures, fetched on the server, so the first paint has them. The effect below
  // keeps it only when the browser's own identity is that same demo account; any other identity discards it and loads as before.
  const [audit, setAudit] = useState<AuditSummary | null>((initial?.audit as AuditSummary | undefined) ?? null);
  const [ordersSummary, setOrdersSummary] = useState<unknown>(initial?.orders ?? null);
  const [scoreV2, setScoreV2] = useState<{ status: number | null; body: unknown }>(initial?.v2 ?? { status: null, body: null });
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(initial?.userId ?? null);
  const [dashboardMode, setDashboardMode] = useState<'demo' | 'real' | null>(initial ? 'demo' : null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [tapeReceipt, setTapeReceipt] = useState<{ orderId: string; symbol?: string; row?: OrderRow; origin: DOMRect | null; focus: HTMLElement | null } | null>(null);
  const [tapeOpen, setTapeOpen] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);

  const { accessToken, isLoading: authLoading, refreshAccessToken } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  // One request helper for the explain views: a signed-in account sends its token, a demo account is read-only and sends none.
  const explainRequest = useCallback(async (path: string, init?: { method?: string; body?: unknown }) => {
    const url = `${apiBase()}${path}`;
    const options: RequestInit = init?.body !== undefined
      ? { method: init.method ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body) }
      : { method: init?.method };
    const r = dashboardMode === 'real'
      ? await authFetch(url, options, { accessToken, refreshAccessToken })
      : await fetch(url, options);
    return { status: r.status, body: await r.json().catch(() => null) };
  }, [dashboardMode, accessToken, refreshAccessToken]);

  const handleShare = async () => {
    if (!resolvedUserId) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/share/${resolvedUserId}`);
      toast.show({ title: 'Share link copied', detail: 'It opens the published score card of this account.' });
    } catch {
      toast.show({ title: 'The link was not copied', detail: `Copy it by hand: ${window.location.origin}/share/${resolvedUserId}` });
    }
  };

  const handleDownloadReport = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const r = await downloadReport({ mode: dashboardMode, userId: resolvedUserId }, { accessToken, refreshAccessToken });
      if (!r.ok) setDownloadError(r.message ?? 'Could not prepare the report. Please try again.');
      else track('report_download');
    } catch {
      setDownloadError('Could not prepare the report. Please try again.');
    } finally {
      setDownloading(false); // never left on "preparing"
    }
  };

  const urlUserId = searchParams.get('userId');
  const sample = searchParams.get('sample') === '1';
  // The period in the address (orders of 2026-12-03): the orders summary is read for that window. The main load reads the window the
  // address has when it runs; `loadedWindow` is the window the figures on screen were read for, so a later change reads only the summary.
  const period = periodFromParams((k) => searchParams.get(k));
  const windowQs = periodQuery(period);
  const windowRef = useRef(windowQs);
  // set in an effect declared before the main load effect, so the load reads the current window (effects run in order)
  useEffect(() => { windowRef.current = windowQs; }, [windowQs]);
  const loadedWindow = useRef<string | null>('');
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [ordersTry, setOrdersTry] = useState(0);
  useEffect(() => {
    if (authLoading) return; // wait for auth resolution
    const storageUserId = localStorage.getItem('userId');
    const identity = resolveIdentityState(urlUserId, storageUserId, accessToken, sample);

    if (identity.mode === 'redirect') {
      router.replace('/login'); // IA v4: a signed-out visitor to /app/* without a demo account goes to log in
      return;
    }
    if (identity.shouldClearStorage) localStorage.removeItem('userId');
    if (identity.shouldSetStorage && identity.effectiveUserId) localStorage.setItem('userId', identity.effectiveUserId);

    const mode = identity.mode;
    // (an orders summary or a grade the server could not read in time is read again here, not left as "not computed")
    if (initial && mode === 'demo' && identity.effectiveUserId === initial.userId && windowRef.current === '' && initial.orders !== null && (initial.v2.status ?? 500) < 500) {
      track('dashboard_view'); // the server already sent this account's figures; nothing to fetch
      return;
    }
    if (initial) { // the server sent a demo account that this browser is not showing (for example a signed-in account): start over
      setAudit(null); setOrdersSummary(null); setScoreV2({ status: null, body: null }); setDashboardMode(null); setResolvedUserId(null); setLoading(true);
    }
    let live = true;

    const load = async () => {
      try {
        const fetchFn = mode === 'real'
          ? (url: string) => authFetch(url, {}, { accessToken, refreshAccessToken })
          : (url: string) => fetch(url);
        const query = buildQuery(mode, identity.effectiveUserId);
        const loadWindow = windowRef.current;
        const baseUrl = apiBase();
        const res = await fetchFn(`${baseUrl}/audit/score${query}`);
        if (!live) return;
        setDashboardMode(mode);
        setResolvedUserId(identity.effectiveUserId);
        if (mode === 'real' && !res.ok) {
          setAudit(null);
          return;
        }
        if (!res.ok) throw new Error('Failed to fetch audit data');
        const a = await res.json();
        // The measured score and the measured order views. A failure in either never blocks the dashboard.
        const [v2, o] = await Promise.all([
          fetchFn(`${baseUrl}/audit/v2${query}`).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) })).catch(() => ({ status: 500, body: null })),
          fetchFn(`${baseUrl}/audit/orders-summary${joinQuery(query, loadWindow)}`).then(async (r) => (r.ok ? await r.json().catch(() => null) : null)).catch(() => null),
        ]);
        if (!live) return;
        loadedWindow.current = loadWindow;
        setAudit(a);
        setScoreV2(v2);
        setOrdersSummary(o);
        setOrdersFailed(o === null);
        setError(null);
        track('dashboard_view');
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Something went wrong');
      } finally {
        if (live) setLoading(false);
      }
    };
    void load();
    return () => { live = false; };
  }, [authLoading, accessToken, refreshAccessToken, urlUserId, sample, router, initial]);

  const v2Body = scoreV2.body as (V2Response & { demo?: unknown }) | null;
  const isDemoData = dashboardMode === 'demo' || !!v2Body?.demo;
  const auth = { accessToken, refreshAccessToken };
  const shellUser = dashboardMode === 'demo' ? resolvedUserId : (urlUserId ?? null);
  const query = dashboardMode ? buildQuery(dashboardMode, resolvedUserId) : '';

  // A new period in the address: read the orders summary for it (the grade stays the whole history's: it is not recomputed per window).
  useEffect(() => {
    if (!dashboardMode || loading || loadedWindow.current === windowQs) return;
    if (dashboardMode === 'demo' && !resolvedUserId) return;
    let live = true;
    const url = `${apiBase()}/audit/orders-summary${joinQuery(query, windowQs)}`;
    const req = dashboardMode === 'real' ? authFetch(url, {}, { accessToken, refreshAccessToken }) : fetch(url);
    // the figures of the previous period are cleared at once: they are never shown under the new period's name (review, finding 2)
    setOrdersSummary(null);
    setOrdersFailed(false);
    req.then(async (r) => (r.ok ? await r.json().catch(() => null) : null)).catch(() => null).then((o) => {
      if (!live) return;
      loadedWindow.current = windowQs;
      setOrdersSummary(o);
      setOrdersFailed(o === null);
    });
    return () => { live = false; };
  }, [windowQs, dashboardMode, loading, resolvedUserId, query, accessToken, refreshAccessToken, ordersTry]);
  const ordersLoading = ordersSummary === null && !ordersFailed;
  const retryOrders = () => { loadedWindow.current = null; setOrdersTry((n) => n + 1); };
  const periodQs = periodQuery({ ...period, compare: false });
  const periodExtra: Record<string, string> = Object.fromEntries(new URLSearchParams(windowQs));
  const gradeBand = (v2Body as { result?: { band?: [number, number] | null } } | null)?.result?.band ?? null;
  const windowWords = period.from ? periodWords(period) : null;   // null: the whole history, which the audit's own period names

  const openOrder = (row: OrderRow, origin: DOMRect | null) => {
    if (!row.orderId) return
    setTapeReceipt({ orderId: row.orderId, symbol: row.symbol, row, origin, focus: document.activeElement instanceof HTMLElement ? document.activeElement : null })
    setTapeOpen(true)
  };
  /** An order named by an Ask answer: its id, and its symbol when the answer carries one. */
  const openAsked = (orderId: string, symbol?: string) => {
    const el = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setTapeReceipt({ orderId, symbol, origin: el?.getBoundingClientRect() ?? null, focus: el })
    setTapeOpen(true)
  };
  // design v5 (PROPOSAL §3.2): one primary action, the rest behind "⋯"
  const primary = audit ? (
    <HeaderAction variant="primary" loading={downloading} onClick={handleDownloadReport} label="Download PDF" icon={<Download aria-hidden="true" />} />
  ) : null;
  const more = audit ? [
    { label: 'How it’s measured', onSelect: () => setMethodOpen(true) },
    ...(dashboardMode === 'demo' ? [{ label: 'Share', onSelect: () => { void handleShare(); } }] : []),
  ] : undefined;
  const PAGE_COPY: Partial<Record<View, { title: string; description: string }>> = {
    // design v5 step 5: the period and the order count are the header's sentence (served figures; a missing count is not printed as 0)
    home: { title: 'Home', description: homeDescription(audit ? (windowWords ?? monthLabel(audit.period.start, audit.period.end)) : null, audit ? (describeHeadline(ordersSummary, isDemoData)?.orders ?? null) : null, isDemoData) },
    orders: { title: 'Orders', description: 'Every order, what it cost, and its receipt.' },
    flagged: { title: 'Flagged orders', description: 'Orders that met one of FillScore’s fixed rules.' },
    compare: { title: 'Comparisons', description: `Median execution cost per group, with a ${RANK_LEVEL_PERCENT} interval.` },
    review: { title: 'AI review', description: 'A language model explains the measured figures. It writes no number.' },
    reports: { title: 'Reports', description: 'Signed reports you can verify without us.' },
    costs: { title: 'Costs', description: audit ? `What the orders cost in ${windowWords ?? monthLabel(audit.period.start, audit.period.end)}, and where the cost came from.` : 'What the orders cost, and where the cost came from.' },
  };

  return (
    <AppPage dataSource={audit ? (isDemoData ? 'synthetic-demo' : 'real-user') : null} title={PAGE_COPY[view]?.title ?? null} description={PAGE_COPY[view]?.description ?? null}
      ownHeading={PAGE_COPY[view] === undefined}
      periodPicker={view === 'home' || view === 'costs' || view === 'orders'}
      period={audit ? formatPeriodLabel(audit.period.start, audit.period.end) : null}
      venue={audit ? VENUES[audit.exchange?.toLowerCase()] ?? audit.exchange : null} primary={primary} more={more}>
      <MethodSheet isDemo={isDemoData} open={methodOpen} onOpenChange={setMethodOpen} />

      {loading && <Loading view={view} />}

      {error && !loading && (
        <Banner kind="refused" title="The audit could not be loaded" action={<Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>}>
          The server gave no usable answer for this account. Nothing in the account was changed.
        </Banner>
      )}

      {!audit && !loading && !error && dashboardMode === 'demo' && (
        <EmptyState title="No demo audit found" action={<Link href="/" className="text-ui-ink">Return to the home page and choose a demo account</Link>}>
          The demo account in the address was not found.
        </EmptyState>
      )}

      {!audit && !loading && !error && dashboardMode === 'real' && (
        <div className="flex flex-col gap-12">
          {view === 'home' && <AskHome mode="blocked" accessToken={accessToken} />}
          {view === 'home'
            ? <OnboardingChecklist accessToken={accessToken} refreshAccessToken={refreshAccessToken} />
            : <ConnectPrompt />}
        </div>
      )}

      {audit && !loading && (() => {
        const v1Computed = audit.v1Computed !== false;
        const cards = v1Computed ? buildComponentCards(audit.breakdown) : [];
        const skipped = skippedNotice(audit.skippedTrades);
        return (
          <div className="flex flex-col gap-5" data-view-body="">
            {/* design v3.1: on the overview the sample-data notice is one slim printed line in chapter 1 (Overview, sampleNote) */}
            {downloadError && <Banner kind="refused" title="The report was not downloaded">{downloadError}</Banner>}

            {view === 'home' && dashboardMode !== null && (() => {
              const headline = describeHeadline(ordersSummary, isDemoData)
              const grade = gradeView(scoreV2.status, scoreV2.body)
              // The recorded and live answers are about the whole history (the grade and the estimate are not windowed), so their scope names
              // the whole history, never the period on the page (review of server features 1, finding 1).
              const scope = monthLabel(audit.period.start, audit.period.end)
              return (
                <div className="flex flex-col gap-4" data-testid="home-view">
                  {/* a signed-in account with trades but no measured order yet: the checklist stands above the figures (PROPOSAL §4 rows 7 and 12) */}
                  {dashboardMode === 'real' && !headline ? <OnboardingChecklist accessToken={accessToken} refreshAccessToken={refreshAccessToken} /> : null}
                  <CostLead headline={headline} ordersBody={ordersSummary} isDemo={isDemoData} loading={ordersLoading} failed={ordersFailed} onRetry={retryOrders}
                    chart={<HomeCostByDay request={explainRequest} query={joinQuery(query, windowQs)} initial={windowQs === '' ? initial?.days : undefined} />}
                    footer={headline ? <Link href={`${viewHref('costs', shellUser, !!accessToken, periodExtra)}`} className="inline-flex items-center self-start text-[14px] font-medium text-ui-ink pointer-coarse:min-h-11">See the costs in full</Link> : null} />
                  <div className="grid gap-4 xl:grid-cols-2">
                    <CostliestOrders request={explainRequest} query={joinQuery(query, periodQs)} initial={windowQs === '' ? initial?.costliest : undefined} onOpenOrder={openOrder} />
                    <GradesCard grade={grade} band={gradeBand} v1={{ grade: audit.fillGrade, score: audit.avgFillScore }} windowed={windowQs !== ''} isDemo={isDemoData} stampPeriod={scope} />
                  </div>
                  {dashboardMode === 'demo' && resolvedUserId
                    ? <AskHome mode="demo" demoId={resolvedUserId} signedIn={!!accessToken} scope={scope} onOpenOrder={openAsked} />
                    : headline
                      ? <AskHome mode="live" mlBaseUrl={ML_URL} accessToken={accessToken} scope={scope} onOpenOrder={openAsked} />
                      : <AskHome mode="blocked" accessToken={accessToken} />}
                  <CoveragePanel request={explainRequest} query={query} />
                </div>
              )
            })()}

            {view === 'costs' && (
              <CostsView
                grade={gradeView(scoreV2.status, scoreV2.body)}
                headline={describeHeadline(ordersSummary, isDemoData)}
                costVs={v2Body?.costVsExpected}
                ordersBody={ordersSummary}
                isDemo={isDemoData}
                facts={scopeFacts(audit, audit.current, period.from ? null : orderCountsOf(ordersSummary))}   /* with a period chosen the card stays on the whole history, as its Period row says: no windowed count beside a whole-history value (review, finding 4) */
                v1={{ grade: audit.fillGrade, score: audit.avgFillScore }}
                freshness={dashboardMode === 'real' ? <SyncFreshness accessToken={accessToken} refreshAccessToken={refreshAccessToken} /> : undefined}
                band={gradeBand}
                periodLabel={monthLabel(audit.period.start, audit.period.end)}   /* the grade stamp names the whole history it was measured over */
                loading={ordersLoading} failed={ordersFailed} onRetry={retryOrders}
                initialDays={initial?.days} initialCostliest={initial?.costliest}
                query={query}
                windowQs={windowQs}
                periodQs={periodQs}
                request={explainRequest}
                onOpenOrder={openOrder}
              />
            )}
            {view === 'costs' && dashboardMode !== null && <CoveragePanel request={explainRequest} query={query} />}
            {(view === 'costs' || view === 'home') && tapeReceipt && dashboardMode !== null && (
              // its own boundary: it first loads on a click, and it is never in the server's HTML
              <Suspense fallback={null}>
                <OrderReplay open={tapeOpen} onOpenChange={setTapeOpen} orderId={tapeReceipt.orderId} symbol={tapeReceipt.symbol}
                  query={query} request={explainRequest} row={tapeReceipt.row} origin={tapeReceipt.origin} demo={dashboardMode === 'demo'}
                  evidenceHref={dashboardMode === 'real' ? viewHref('reports', shellUser, !!accessToken) : undefined}
                  onCloseAutoFocus={(e) => { const el = tapeReceipt.focus; if (el?.isConnected) { e.preventDefault(); el.focus() } }} />
              </Suspense>
            )}

            {view === 'orders' && dashboardMode !== null && (
              <OrdersView key={joinQuery(query, windowQs)} query={joinQuery(query, windowQs)} mode={dashboardMode} auth={auth} request={explainRequest} openOrderId={searchParams.get('order')} />
            )}
            {view === 'flagged' && dashboardMode !== null && (
              <RulesView key={query} query={query} readOnly={dashboardMode !== 'real'} request={explainRequest} />
            )}
            {view === 'compare' && dashboardMode !== null && (
              <RankingsView key={query} query={query} request={explainRequest} />
            )}

            {view === 'review' && (
              <div className="flex flex-col gap-5">
                <AgentCouncil userId={dashboardMode === 'real' ? undefined : audit.userId} accessToken={accessToken} symbol="BTCUSDT" mlBaseUrl={ML_URL} />
              </div>
            )}

            {view === 'reports' && (
              <div className="flex flex-col gap-4">
                <EvidencePanel mode={dashboardMode} auth={auth} />
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                  <ScoreRecord
                    key={`${dashboardMode}:${v2Body?.integrityHash ?? 'none'}`}   // a new hash resets "Verified"
                    status={scoreV2.status}
                    body={scoreV2.body}
                    onVerify={dashboardMode === 'real' ? async () => {
                      const r = await authFetch(`${apiBase()}/audit/verify`, {}, { accessToken, refreshAccessToken });
                      return { status: r.status, body: await r.json().catch(() => null) };
                    } : undefined}
                  />
                  <Card id="v1-details" title="Rule-based details (scoring v1)" sentence="The earlier, rule-based grade and its components.">
                    <Disclosure summary="Show the rule-based components">
                      {v1Computed ? (
                        <div className="flex flex-col gap-4">
                          {skipped ? <p data-testid="skipped-trades" className="text-[13px] text-ui-graphite">{skipped}.</p> : null}
                          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                            {cards.map((c) => (
                              <div key={c.key} title={c.tooltip} className="border-b border-ui-rule py-1">
                                <dt className="text-[13px] text-ui-graphite">{c.label}, weight {c.weight}</dt>
                                <dd className="text-ui-ink">{c.score === '—' ? 'No score' : `${c.score} of 100`}, {c.value}<span className="block text-[13px] text-ui-graphite">{c.description}</span></dd>
                              </div>
                            ))}
                          </dl>
                          <p className="text-[13px] text-ui-graphite">Best symbol: {audit.breakdown.bestSymbol}. Worst symbol: {audit.breakdown.worstSymbol}.</p>
                        </div>
                      ) : (
                        <p data-testid="not-computed" className="max-w-[68ch] text-ui-graphite">
                          Not computed for this data. The per-component details of the earlier rule-based grade were not stored for the rebuilt trades. The grade itself stays as it was published, on Costs, and the measured components are in the record behind the grade.
                        </p>
                      )}
                    </Disclosure>
                  </Card>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </AppPage>
  );
}

/** One section of the audit; the route files under app/app/ pick the section. */
export function DashboardSection({ view, initial }: { view: View; initial?: DemoInitial | null }) {
  // No <Suspense> here: these pages render per request, and a boundary around the page would be sent as a hidden second copy of it
  // (e2e/single-copy.spec.ts). Keyed by the account on screen (server features 2, step 2): a client-side move between the own account
  // and a sample account is a new page, never the old state under a new address. Without the key a signed-in account that opened the
  // sample kept its own (empty) state under the sample banner, and its figures and the sample's could meet on one screen.
  return <DashboardContent key={initial?.userId ?? 'own'} view={view} initial={initial} />;
}
