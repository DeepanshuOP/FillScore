'use client'

import { pageWindow } from '../utils/pagination';
import React, { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Download, StickyNote } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '../../lib/utils'
import { openAuthenticatedDownload } from '../lib/downloads';
import { formatUsd, formatSignedBps } from '../ui/format'
import { useSearchParams } from 'next/navigation'
import { AppPage } from '../components/appshell/shellContext'
import { Button, buttonClass } from '../ui/Button'
import { Card, InfoTip, LoadError, Skeleton } from '../ui/blocks'
import { Fig } from '../ui/Fig'
import { Segmented } from '../ui/Segmented'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyState } from '../ui/EmptyState'
import { Field } from '../ui/Field'
import { GradeChip } from '../ui/GradeChip'
import { ValueState } from '../ui/ValueState'
import { formatPeriodLabel } from '../utils/periodLabel'
import { joinQuery, periodFromParams, periodQuery } from '../lib/period'
import { GLOSS } from '../dashboard/receiptCopy'
import { hueCss, hueShare } from '../ui/hue'
import { useAuth } from '../context/AuthContext'
import { authFetch } from '../lib/authFetch'
import { resolveIdentityState } from '../utils/identityResolver'
import { buildQuery } from '../utils/queryBuilder'
import { apiBase } from '../lib/apiBase';
import { SavedViews } from '../components/SavedViews';
import { viewParamsOf } from '../lib/savedViews';
import { moveRowFocus } from '../lib/rowKeys';
import { showCsvExport } from '../utils/csvExport';
import { NOT_COMPUTED } from '../utils/notComputed';
import { formatUtc, withParams } from '../dashboard/ordersTable';
import { AGAINST_PUBLIC_LABEL, AGAINST_PUBLIC_RULE, FILLS_TITLE, PENDING_HIDDEN, againstPublicCell, fillsCoverageTile, type FillVsPublicServed, type FillsCoverage, feeCell, fillsColumns, fillsDescription, fillsPendingTiles, fillsTiles, hiddenMeasures, notComputedLine, pageRangeLine, priceCell, priceDecimalsBySymbol, roleWord, sideWord, sizeCell } from './fillsView';

interface Trade {
  _id: string
  tradeId: string
  /** The order this fill belongs to, when the exchange named it. */
  orderId?: string | null
  note?: string
  exchange: string          // 'binance' | 'bybit' | 'okx'
  symbol: string
  side: 'BUY' | 'SELL'
  quantity: number
  executedAt: string
  executionPrice: number
  notionalValue: number
  isMaker: boolean
  feePaid: number | null   // null = the fee could not be priced (audit F-01), never 0
  /** The fee in USD (the native `feePaid` can be in another asset, so USD math uses this). */
  feeUsd?: number | null
  // The per-trade v1 fields are absent on a rebuilt demo's trades (decision 11): they read "not computed", never 0.
  fillScore: number | null
  fillGrade: 'A' | 'B' | 'C' | 'D' | 'F'
  slippageScore: number | null
  feeScore: number | null
  timingScore: number | null
  exchangeScore: number | null
  slippageBps: number | null
  spreadBps: number | null
  arrivalPriceProxy: number | null
  /** The fill against the public trades, as served (bps signed, or a reason): the cell only words it. */
  fillVsPublic?: FillVsPublicServed
}

interface TradesResponse {
  /** The trades route's flag: false = a demo whose trades carry no v1 measures (backend audit.ts:139-146). */
  v1Computed?: boolean
  trades: Trade[]
  total: number
  page: number
  pages: number
  /** Present with a period: the figures of every fill in it, summed by the server. */
  windowFigures?: { fills: number; orders: number; notionalUsd: number | null; makerRatio: number | null }
  /** Over every fill the query selects: how many have a value against the public trades (counted by the server). */
  fillVsPublicCoverage?: FillsCoverage
}

const VENUE_NAME: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX' }

/** Money-free "not computed" cell: the one ValueState, small. */
const none = (label: string) => <ValueState state="not-computed" label={label} size="cell" />

/** One figure of the strip above the list: a label, the served figure and what it counts. No `value` yet: the label with a skeleton. */
function Fact({ label, value, sub, testid, info, className }: { label: string; value?: string; sub?: string; testid: string; info?: string; className?: string }) {
  return (
    <div data-testid={testid} className={cn('flex min-w-0 flex-col gap-0.5 bg-ui-raised px-4 py-3.5', className)}>
      <p className="flex items-center gap-1 text-[13px] font-medium text-ui-graphite">{label}{info ? <span className="-my-2"><InfoTip label={label} text={info} /></span> : null}</p>
      {value === undefined ? <><Skeleton className="my-1 h-5 w-24" /><Skeleton className="h-4 w-28" /><span className="sr-only">Loading</span></>
        : <><p className="text-[20px] leading-7 font-semibold tracking-[-0.01em] tabular-nums text-ui-ink">{value}</p><p className="text-[13px] leading-snug text-ui-graphite">{sub}</p></>}
    </div>
  )
}

/** The liquidity role as a small sentence-case badge: a maker added liquidity, a taker removed it. */
function RoleBadge({ isMaker }: { isMaker: boolean }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-md px-2 text-[12px] font-medium ring-1 ring-inset',
      isMaker ? 'bg-ui-overlay text-ui-ink ring-transparent' : 'text-ui-graphite ring-ui-rule')}>
      {roleWord(isMaker)}
    </span>
  )
}

/** The "Against public trades" cell: the served value in words, or "insufficient data: <reason>" in the secondary ink. No colour for the value. */
function AgainstPublicCell({ fill }: { fill: FillVsPublicServed | undefined }) {
  const c = againstPublicCell(fill)
  return (
    <td data-testid="fills-against-public" data-kind={c.kind} title={c.title ?? undefined}
      className={cn('min-w-[11rem] max-w-[15.5rem] px-3 py-1.5', c.kind === 'value' ? 'text-[13px] leading-snug text-ui-ink' : 'text-[12px] leading-4 text-ui-graphite')}>
      {c.text}
    </td>
  )
}

/** A fee cell: money style, with the exact value in the title when it reads "<$0.01". */
function FeeText({ feeUsd }: { feeUsd: number | null | undefined }) {
  const f = feeCell(feeUsd)
  return <Fig text={f.text} exact={f.title} />
}

function TradesContent() {
  const [trades, setTrades] = useState<Trade[]>([])
  const [total, setTotal] = useState(0)
  const [v1Computed, setV1Computed] = useState<boolean | undefined>(undefined)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const lastAsked = useRef(0)
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [urlUserId, setUrlUserId] = useState<string | null>(null)
  const [dashboardMode, setDashboardMode] = useState<'demo' | 'real' | null>(null)

  const { accessToken, isLoading: authLoading, refreshAccessToken } = useAuth()
  const searchParams = useSearchParams()
  // The period in the address (orders of 2026-12-03): fills are listed and summed for [from, to); absent = the whole history.
  const period = periodFromParams((k) => searchParams.get(k))
  const windowQs = periodQuery(period)
  const [windowFigures, setWindowFigures] = useState<NonNullable<Parameters<typeof fillsTiles>[0]>['current'] | null>(null)
  const [coverage, setCoverage] = useState<FillsCoverage | null>(null)
  const [exporting, setExporting] = useState(false)
  // Human-readable exchange label derived from the loaded trades; several exchanges read "All exchanges".
  const [displayExchange, setDisplayExchange] = useState<string>('All exchanges')
  const [exchangeRaw, setExchangeRaw] = useState<string>('')

  // the page's cards and period come from the server (`/audit/score`, `/audit/orders-summary`); the browser sums nothing
  const [scoreBody, setScoreBody] = useState<(Parameters<typeof fillsTiles>[0] & { period?: { start: string; end: string } }) | null>(null)
  const [ordersBody, setOrdersBody] = useState<unknown>(null)
  // Loading is not a measurement (orders of 2026-12-03): nothing is said about the fills or the figures until their first answer is in.
  const [figuresLoaded, setFiguresLoaded] = useState(false)
  const [firstLoadDone, setFirstLoadDone] = useState(false)

  // Notes
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [noteStatus, setNoteStatus] = useState<''|'saved'|'error'>('')

  useEffect(() => {
    if (selectedTrade) {
      setNoteText(selectedTrade.note || '')
      setNoteStatus('')
    }
  }, [selectedTrade])

  const saveNote = async () => {
    if (!selectedTrade) return
    setSavingNote(true)
    setNoteStatus('')
    if (!dashboardMode) return;
    try {
      const fetchFn = dashboardMode === 'real' ? (url: string, opts?: any) => authFetch(url, opts, { accessToken, refreshAccessToken }) : fetch;
      const query = buildQuery(dashboardMode, userId);
      const url = `${apiBase()}/audit/trades/${selectedTrade.tradeId}/note${query}`;

      const payload: any = { note: noteText, symbol: selectedTrade.symbol };
      if (dashboardMode === 'demo') {
        payload.userId = userId;
      }

      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      if (!res.ok) throw new Error('Failed to save note')
      const data = await res.json()

      const updatedTrades = trades.map(t => t.tradeId === selectedTrade.tradeId && t.symbol === selectedTrade.symbol ?{ ...t, note: data.note } : t)
      setTrades(updatedTrades)
      setSelectedTrade({ ...selectedTrade, note: data.note })

      setNoteStatus('saved')
      setTimeout(() => setNoteStatus(''), 2000)
    } catch {
      setNoteStatus('error')
      setTimeout(() => setNoteStatus(''), 2000)
    } finally {
      setSavingNote(false)
    }
  }

  // Filters
  // The filters start from the address (`symbol`, `side`, `grade`) so a stored view applies by its address.
  const urlSymbol = searchParams.get('symbol') ?? 'ALL'
  const urlSide = searchParams.get('side') === 'BUY' || searchParams.get('side') === 'SELL' ? (searchParams.get('side') as string) : 'ALL'
  const urlGrade = /^[A-F]$/.test(searchParams.get('grade') ?? '') ? (searchParams.get('grade') as string) : 'ALL'
  const [symbolFilter, setSymbolFilter] = useState(urlSymbol)
  const [sideFilter, setSideFilter] = useState(urlSide)
  const [gradeFilter, setGradeFilter] = useState(urlGrade)
  useEffect(() => { setSymbolFilter(urlSymbol); setSideFilter(urlSide); setGradeFilter(urlGrade); setPage(1) }, [urlSymbol, urlSide, urlGrade])
  const [sortBy, setSortBy] = useState('executedAt')
  const [sortDir, setSortDir] = useState<'asc'|'desc'>('desc')

  const fetchFigures = async (uid: string | null, mode: 'demo' | 'real') => {
    const fetchFn = mode === 'real' ? (url: string) => authFetch(url, {}, { accessToken, refreshAccessToken }) : fetch;
    const query = buildQuery(mode, uid);
    const get = async (path: string) => { try { const r = await fetchFn(`${apiBase()}${path}${query}`); return r.ok ? await r.json() : null } catch { return null } };
    // the orders summary is read for the period in the address; the score stays the whole history's
    const getWindowed = async (path: string) => { try { const r = await fetchFn(`${apiBase()}${path}${joinQuery(query, windowQs)}`); return r.ok ? await r.json() : null } catch { return null } };
    const [score, orders] = await Promise.all([get('/audit/score'), getWindowed('/audit/orders-summary')])
    setScoreBody(score)
    setOrdersBody(orders)
    setFiguresLoaded(true)
  }

  useEffect(() => {
    if (authLoading) return;
    const urlUser = searchParams.get('userId')
    const storageUserId = localStorage.getItem('userId')

    const identity = resolveIdentityState(urlUser, storageUserId, accessToken, searchParams.get('sample') === '1');

    if (identity.mode === 'redirect') {
      window.location.href = '/login';   // IA v4: a signed-out visitor to /app/* without a demo account goes to log in
      return;
    }

    if (identity.shouldClearStorage) localStorage.removeItem('userId');
    if (identity.shouldSetStorage && identity.effectiveUserId) localStorage.setItem('userId', identity.effectiveUserId);

    setDashboardMode(identity.mode);
    setUserId(identity.effectiveUserId);
    setUrlUserId(urlUser);

    fetchFigures(identity.effectiveUserId, identity.mode);
  }, [authLoading, accessToken, searchParams])

  useEffect(() => {
    if (!dashboardMode || (dashboardMode === 'demo' && !userId)) return
    fetchTrades()
  }, [userId, dashboardMode, page, symbolFilter, sideFilter, gradeFilter, windowQs])

  // a new period starts at the first page (the new period may have fewer pages than the one before)
  useEffect(() => { setPage(1) }, [windowQs])

  const fetchTrades = async () => {
    if (!dashboardMode) return;
    const asked = ++lastAsked.current   // only the answer to the last filter, page or period asked for is shown
    setLoading(true)
    setFailed(false)
    try {
      const fetchFn = dashboardMode === 'real' ? (url: string) => authFetch(url, {}, { accessToken, refreshAccessToken }) : fetch;

      const paramsObj: Record<string, string> = {
        page: String(page),
        limit: '50'
      };
      if (symbolFilter) paramsObj.symbol = symbolFilter;
      if (sideFilter) paramsObj.side = sideFilter;
      if (gradeFilter) paramsObj.grade = gradeFilter;

      if (period.from && period.to) { paramsObj.from = period.from; paramsObj.to = period.to }   // fills executed in [from, to)
      const query = buildQuery(dashboardMode, userId, paramsObj);
      const res = await fetchFn(`${apiBase()}/audit/trades${query}`)
      if (asked !== lastAsked.current) return

      if (dashboardMode === 'real' && res.status === 404) {
        setTrades([])
        setTotal(0)
        setPages(1)
        setFirstLoadDone(true)
        return;
      }

      if (!res.ok) throw new Error('fills not served')
      const data: TradesResponse = await res.json()
      if (asked !== lastAsked.current) return
      setTrades(data.trades)
      setV1Computed(data.v1Computed)
      setTotal(data.total)
      setPages(data.pages)
      setWindowFigures(data.windowFigures ?? null)
      setCoverage(data.fillVsPublicCoverage ?? null)
      // Derive the exchange label from the loaded trades.
      if (data.trades.length > 0) {
        const exchangeSet = new Set<string>(data.trades.map((t: Trade) => t.exchange))
        if (exchangeSet.size === 1) {
          const raw = data.trades[0].exchange
          setExchangeRaw(raw)
          setDisplayExchange(
            raw === 'binance' ? 'Binance Spot' :
            raw === 'bybit'   ? 'Bybit Derivatives' :
            raw.charAt(0).toUpperCase() + raw.slice(1)
          )
        } else {
          setExchangeRaw('')
          setDisplayExchange('All exchanges')
        }
      }
      setFirstLoadDone(true)
    } catch {
      if (asked === lastAsked.current) { setTrades([]); setFailed(true) }   // a failed request is not an empty list
    } finally {
      if (asked === lastAsked.current) setLoading(false)
    }
  }

  const formatPrice = (p: number | undefined | null) => {
    if (p == null || isNaN(p)) return null
    return p >= 1000
      ? p.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })
      : p.toFixed(4)
  }

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(col)
      setSortDir('desc')
    }
  }

  // A2: a measure that no loaded row has is left out of the table, and one line says so and why (fillsView.ts)
  // before the first rows are in, the measure columns and the "not computed" line are not drawn (what the data hides is not yet known)
  const hidden = firstLoadDone ? hiddenMeasures(trades) : PENDING_HIDDEN
  const notComputed = firstLoadDone ? notComputedLine(hidden, v1Computed) : null
  const columnCount = fillsColumns(hidden, dashboardMode === 'demo').length

  const sortedTrades = [...trades].sort((a, b) => {
    let av: number, bv: number
    if (sortBy === 'executedAt') {
      av = new Date(a.executedAt).getTime()
      bv = new Date(b.executedAt).getTime()
    } else if (sortBy === 'fillScore') {
      if (a.fillScore == null || b.fillScore == null) return (a.fillScore == null ? 1 : 0) - (b.fillScore == null ? 1 : 0)
      av = a.fillScore; bv = b.fillScore
    } else if (sortBy === 'notionalValue') {
      av = a.notionalValue; bv = b.notionalValue
    } else if (sortBy === 'executionPrice') {
      av = a.executionPrice; bv = b.executionPrice
    } else if (sortBy === 'quantity') {
      av = a.quantity; bv = b.quantity
    } else if (sortBy === 'slippageBps') {
      // Not computed sorts last in either direction; it is never ranked as 0.
      if (a.slippageBps == null || b.slippageBps == null) return (a.slippageBps == null ? 1 : 0) - (b.slippageBps == null ? 1 : 0)
      av = a.slippageBps; bv = b.slippageBps
    } else {
      // a fee without a USD value prints "not computed": it sorts last in either direction, never by its native amount (review of step 9)
      if (a.feeUsd == null || b.feeUsd == null) return (a.feeUsd == null ? 1 : 0) - (b.feeUsd == null ? 1 : 0)
      av = a.feeUsd; bv = b.feeUsd
    }
    return sortDir === 'asc' ? av - bv : bv - av
  })

  const decimals = priceDecimalsBySymbol(trades)

  const currentIndex = selectedTrade ? sortedTrades.findIndex(t => t._id === selectedTrade._id) : -1
  const goToPrev = () => { if (currentIndex > 0) setSelectedTrade(sortedTrades[currentIndex - 1]) }
  const goToNext = () => { if (currentIndex < sortedTrades.length - 1) setSelectedTrade(sortedTrades[currentIndex + 1]) }

  const handleExport = async () => {
    if (exporting || !dashboardMode || (dashboardMode === 'demo' && !userId)) return;
    setExporting(true);

    const filters: Record<string, string> = {};
    if (exchangeRaw && exchangeRaw !== 'multi') {
      filters.exchange = exchangeRaw;
    }

    try {
      if (dashboardMode === 'real') {
        await openAuthenticatedDownload('export', '/audit/trades/export', filters, { accessToken, refreshAccessToken });
      } else {
        const query = buildQuery(dashboardMode, userId, Object.keys(filters).length ? filters : undefined);
        window.open(`${apiBase()}/audit/trades/export${query}`, '_blank');
      }
    } finally {
      setTimeout(() => setExporting(false), 300);
    }
  };

  const clearFilters = () => { setSymbolFilter('ALL'); setSideFilter('ALL'); setGradeFilter('ALL'); setPage(1); }
  const filtered = symbolFilter !== 'ALL' || sideFilter !== 'ALL' || gradeFilter !== 'ALL'
  const isDemo = dashboardMode === 'demo'
  const stale = loading && trades.length > 0           // the rows of the filter or page before are still on screen
  const empty = !loading && !failed && trades.length === 0

  // a filter chip: "Symbol: All" opens the choices (the same chip shape as Orders' side filter)
  const filterChip = (label: string, value: string, options: string[], onChange: (v: string) => void) => (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn('inline-flex min-h-9 items-center gap-1 rounded-lg border border-ui-rule bg-ui-overlay px-3 text-[14px] font-medium text-ui-ink pointer-coarse:min-h-11', value !== 'ALL' && 'ring-1 ring-ui-ink')}
        aria-label={`${label}: ${value === 'ALL' ? 'All' : value}`}>
        {label}: {value === 'ALL' ? 'All' : value}<ChevronDown aria-hidden="true" className="size-4 text-ui-graphite" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-app>
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => <DropdownMenuRadioItem key={o} value={o}>{o === 'ALL' ? 'All' : o}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const sortHead = (col: string, label: string, numeric = false) => (
    <th scope="col" aria-sort={sortBy === col ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('sticky top-0 z-10 bg-ui-overlay px-3 py-2.5 text-[13px] font-medium whitespace-nowrap text-ui-graphite shadow-[inset_0_-1px_0_var(--ui-rule)]', numeric ? 'text-right' : 'text-left')}>
      <button type="button" onClick={() => handleSort(col)}
        className={cn('inline-flex items-center gap-1 rounded-[6px] hover:text-ui-ink focus-visible:outline-2 focus-visible:outline-[var(--ui-focus)] pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center', sortBy === col && 'text-ui-ink')}>
        {label}
        {sortBy === col ? (sortDir === 'desc' ? <ArrowDown aria-hidden="true" className="size-3" /> : <ArrowUp aria-hidden="true" className="size-3" />) : null}
      </button>
    </th>
  )
  // the "Against public trades" header carries the rule in an info tooltip (a button, so keyboard and touch reach it)
  const infoHead = (label: string, info: string) => (
    <th scope="col" className="sticky top-0 z-10 bg-ui-overlay px-3 py-2.5 text-left text-[13px] font-medium whitespace-nowrap text-ui-graphite shadow-[inset_0_-1px_0_var(--ui-rule)]">
      <span className="inline-flex items-center gap-1">{label}<span className="-my-2"><InfoTip label={label} text={info} /></span></span>
    </th>
  )
  const plainHead = (label: string, numeric = false) => (
    <th scope="col" className={cn('sticky top-0 z-10 bg-ui-overlay px-3 py-2.5 text-[13px] font-medium whitespace-nowrap text-ui-graphite shadow-[inset_0_-1px_0_var(--ui-rule)]', numeric ? 'text-right' : 'text-left')}>{label}</th>
  )

  const actions = showCsvExport(dashboardMode) ? (
    <Button variant="secondary" size="sm" onClick={handleExport} loading={exporting}>
      {exporting ? 'Exporting' : <><Download aria-hidden="true" />Export CSV</>}
    </Button>
  ) : null

  const sel = selectedTrade
  const noV1 = v1Computed === false   // the server's flag: this account's fills never carried the v1 per-fill measures
  const arrival = sel ? formatPrice(sel.arrivalPriceProxy) : null

  return (
    <AppPage title="Fills" description={fillsDescription(firstLoadDone, total, displayExchange)} periodPicker
      period={scoreBody?.period ? formatPeriodLabel(scoreBody.period.start, scoreBody.period.end) : figuresLoaded ? 'All stored fills' : null}
      dataSource={dashboardMode === 'demo' ? 'synthetic-demo' : dashboardMode === 'real' ? 'real-user' : null}
      venue={exchangeRaw ? (VENUE_NAME[exchangeRaw.toLowerCase()] ?? displayExchange) : null} actions={actions}>
      <div className="flex flex-col gap-4">
        {/* the account's figures in one strip: the list under it is the page's subject, so nothing here is larger than a row's title */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ui-rule bg-ui-rule shadow-ui xl:grid-cols-[1fr_1fr_1.1fr_1.3fr_2fr]" data-testid="fills-tiles" aria-busy={!figuresLoaded || !firstLoadDone}>
          {figuresLoaded
            ? fillsTiles(windowQs && windowFigures ? { ...scoreBody, current: windowFigures } : scoreBody, ordersBody, isDemo).map((t) => <Fact key={t.id} label={t.label} value={t.value} sub={t.sub} testid={`fills-tile-${t.id}`} info={t.id === 'maker' ? GLOSS.makerShare : undefined} />)
            : fillsPendingTiles(isDemo).filter((t) => t.id !== 'coverage').map((t) => <Fact key={t.id} label={t.label} testid={`fills-tile-${t.id}`} />)}
          {/* the served coverage of the fills the table lists: it arrives with the first page of fills */}
          {firstLoadDone || (failed && !loading)
            ? (() => { const c = fillsCoverageTile(coverage); return <Fact key={c.id} label={c.label} value={c.value} sub={c.sub} testid="fills-tile-coverage" info={AGAINST_PUBLIC_RULE} className="max-xl:col-span-2" /> })()
            : <Fact key="coverage" label="Public-trade coverage" testid="fills-tile-coverage" className="max-xl:col-span-2" />}
        </div>
        {notComputed ? <p data-testid="fills-not-computed" className="max-w-[72ch] text-[14px] text-ui-graphite">{notComputed}</p> : null}

        <Card title={FILLS_TITLE} id="fills" sentence="Select a fill for its details and its order’s receipt.">
          <div className="flex flex-wrap items-center gap-2">
            {filterChip('Symbol', symbolFilter, ['ALL', 'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT'], (v) => { setSymbolFilter(v); setPage(1) })}
            <Segmented label="Side" value={sideFilter} onChange={(v) => { setSideFilter(v); setPage(1) }} options={[['ALL', 'All'], ['BUY', 'Buy'], ['SELL', 'Sell']]} />
            {hidden.grade ? null : filterChip('Grade', gradeFilter, ['ALL', 'A', 'B', 'C', 'D', 'F'], (v) => { setGradeFilter(v); setPage(1) })}
            {filtered ? <Button variant="quiet" size="sm" onClick={clearFilters}>Clear filters</Button> : null}
            <span className="ml-auto"><SavedViews page="fills" current={viewParamsOf('fills', { symbol: symbolFilter, side: sideFilter, grade: gradeFilter }, period)} /></span>
          </div>

          {failed && !loading ? <LoadError what="The fills" onRetry={() => { if (dashboardMode) void fetchFigures(userId, dashboardMode); void fetchTrades() }} /> : empty ? (
            <EmptyState title={filtered ? 'No fills match these filters' : period.from ? 'No fills in this period' : 'No fills yet'}
              action={filtered ? <Button variant="secondary" size="sm" onClick={clearFilters}>Clear filters</Button> : undefined}>
              {filtered ? 'Nothing was recorded for this combination.' : period.from ? 'Choose another period above to list its fills.' : 'Fills appear after an exchange is connected and synced.'}
            </EmptyState>
          ) : null}
          {/* phone: each fill is a card (symbol and side, notional on the right, time, size at price, fee, role). A new filter or page
              dims the rows on screen until its own arrive, so the list does not blink. */}
          <ul className={cn('fa-refresh sm:hidden', (empty || failed) && 'hidden')} aria-label="Fills" data-stale={stale || undefined} aria-busy={loading}>
            {loading && !stale ?[...Array(5)].map((_, i) => <li key={i} aria-hidden="true" className="my-2 h-20 rounded-lg bg-ui-overlay" />) : sortedTrades.map((trade) => (
              <li key={trade._id}>
                <button type="button" data-testid="fills-card" onClick={() => { setSelectedTrade(trade); setDrawerOpen(true) }}
                  className="flex min-h-16 w-full flex-col gap-1 border-b border-ui-rule py-3 text-left [overflow-wrap:anywhere]">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 text-[16px] font-semibold text-ui-ink">{trade.symbol}<span aria-hidden="true" className="px-1.5 font-normal text-ui-graphite">{'·'}</span>{sideWord(trade.side)}</span>
                    <span className="shrink-0 text-[16px] font-semibold tabular-nums text-ui-ink">{formatUsd(trade.notionalValue)} <span className="text-[13px] font-normal text-ui-graphite">notional</span></span>
                  </span>
                  <span className="flex items-center justify-between gap-3 text-[14px] text-ui-graphite">
                    <span className="tabular-nums">{formatUtc(trade.executedAt)} UTC</span>
                    <RoleBadge isMaker={trade.isMaker} />
                  </span>
                  <span className="text-[14px] tabular-nums text-ui-graphite">{sizeCell(trade.quantity) ?? 'not recorded'} at {priceCell(trade.executionPrice, decimals[trade.symbol] ?? 2) ?? 'not recorded'}<span aria-hidden="true" className="px-1.5">{'·'}</span>fee <FeeText feeUsd={trade.feeUsd} /></span>
                  <span className="text-[14px] text-ui-graphite" data-testid="fills-card-against-public">Against public trades: {againstPublicCell(trade.fillVsPublic).text}</span>
                </button>
              </li>
            ))}
          </ul>

          {/* relative: the table's visually hidden caption stays inside the scroller instead of widening the page */}
          <div className={cn('fa-refresh relative max-h-[max(440px,calc(100dvh-340px))] overflow-auto rounded-lg border border-ui-rule max-sm:hidden', (empty || (failed && !loading)) && 'hidden')} data-stale={stale || undefined} aria-busy={loading}>
            <table className="w-full min-w-[960px] border-collapse text-[14px] text-ui-ink">
              <thead>
                <tr>
                  {sortHead('executedAt', 'Time (UTC)')}
                  {plainHead('Symbol')}
                  {plainHead('Side')}
                  {sortHead('executionPrice', 'Price', true)}
                  {sortHead('quantity', 'Size', true)}
                  {sortHead('notionalValue', 'Notional', true)}
                  {sortHead('feePaid', dashboardMode === 'demo' ? 'Fee (published rate)' : 'Fee', true)}
                  {infoHead(AGAINST_PUBLIC_LABEL, AGAINST_PUBLIC_RULE)}
                  {hidden.slippage ? null : sortHead('slippageBps', 'Slippage', true)}
                  {plainHead('Maker or taker')}
                  {hidden.score ? null : sortHead('fillScore', 'Score', true)}
                  {hidden.grade ? null : plainHead('Grade')}
                </tr>
              </thead>
              <tbody>
                {loading && !stale ? [...Array(8)].map((_, i) => (
                  <tr key={i} aria-hidden="true">
                    <td colSpan={columnCount} className="px-3 py-3"><div className="h-4 w-full rounded-[6px] bg-ui-overlay/60" /></td>
                  </tr>
                )) : sortedTrades.map((trade) => {
                  const price = priceCell(trade.executionPrice, decimals[trade.symbol] ?? 2)
                  const isSel = selectedTrade?._id === trade._id
                  const scored = trade.fillScore != null && trade.fillScore > 0
                  return (
                    <tr key={trade._id} tabIndex={0} aria-selected={isSel} data-testid="fills-row"
                      onClick={() => { setSelectedTrade(trade); setDrawerOpen(true); }}
                      onKeyDown={e => { if (moveRowFocus(e)) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedTrade(trade); setDrawerOpen(true); } }}
                      className={cn('h-11 cursor-pointer border-t border-ui-rule transition-colors hover:bg-ui-overlay focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ui-focus)]', isSel && 'bg-ui-overlay')}>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <span className="tabular-nums">{formatUtc(trade.executedAt)}</span>
                      </td>
                      <td className="px-3 py-1.5">
                        <div title={trade.symbol} className="inline-flex items-center gap-1.5">
                          {trade.symbol}
                          {trade.note ? <StickyNote aria-hidden="true" className="size-3.5 text-ui-graphite" /> : null}
                          {trade.note ? <span className="sr-only">Has note</span> : null}
                        </div>
                      </td>
                      <td className="px-3 py-1.5">{sideWord(trade.side)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{price ?? none('Price')}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{sizeCell(trade.quantity) ?? none('Size')}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatUsd(trade.notionalValue)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums"><FeeText feeUsd={trade.feeUsd} /></td>
                      <AgainstPublicCell fill={trade.fillVsPublic} />
                      {hidden.slippage ? null : (
                        <td className="px-3 py-1.5 text-right tabular-nums" title={trade.slippageBps === null ? NOT_COMPUTED : undefined}>
                          {trade.slippageBps == null ? none('Slippage') : formatSignedBps(trade.slippageBps)}
                        </td>
                      )}
                      <td className="px-3 py-1.5"><RoleBadge isMaker={trade.isMaker} /></td>
                      {hidden.score ? null : (
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {scored ? Math.round(trade.fillScore as number) : none('Fill score')}
                        </td>
                      )}
                      {hidden.grade ? null : (
                        <td className="px-3 py-2">
                          {trade.fillGrade ? <GradeChip grade={trade.fillGrade} size="sm" label={`Grade ${trade.fillGrade}`} /> : none('Grade')}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className={cn('flex flex-wrap items-center justify-between gap-3', (empty || (failed && !loading)) && 'hidden')}>
            <p className="text-[13px] text-ui-graphite tabular-nums">
              {firstLoadDone ? pageRangeLine(page, total, 50) : <span aria-hidden="true" className="block h-4 w-40 rounded-md bg-ui-overlay" />}
            </p>
            <nav aria-label="Pagination" className="flex flex-wrap gap-1">
              {pageWindow(page, pages).map((item, idx) => item === 'ellipsis' ? (
                <span key={`gap-${idx}`} aria-hidden="true" className="grid h-8 w-5 place-items-center text-[13px] text-ui-graphite">…</span>
              ) : (
                <button key={item} type="button" onClick={() => setPage(item)}
                  aria-label={`Page ${item}`}
                  aria-current={page === item ? 'page' : undefined}
                  className={cn('grid h-8 min-w-8 place-items-center rounded-[8px] px-2 text-[13px] tabular-nums ring-1 ring-inset pointer-coarse:h-11 pointer-coarse:min-w-11',
                    page === item ? 'bg-ui-overlay text-ui-ink ring-ui-edge' : 'text-ui-graphite ring-ui-rule hover:text-ui-ink')}>{item}</button>
              ))}
            </nav>
          </div>
        </Card>
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-ui-raised sm:max-w-[440px]">
          <SheetDescription className="sr-only">The details of one fill.</SheetDescription>
          {sel ? (
            <div className="flex flex-col gap-6 p-5">
              <header className="flex flex-col gap-2">
                <SheetTitle className="text-[1.25rem] leading-7 font-semibold tracking-[-0.015em] text-ui-ink">{sel.symbol}</SheetTitle>
                <div className="flex flex-wrap items-center gap-3 text-[13px]">
                  <span className="font-medium text-ui-ink">{sideWord(sel.side)}</span>
                  <RoleBadge isMaker={sel.isMaker} />
                  <span className="text-ui-graphite tabular-nums">{formatUtc(sel.executedAt)} UTC</span>
                </div>
              </header>

              {/* what the fill came to against the public trades just before it: the fill's one measured finding */}
              <div className="flex flex-col gap-1 rounded-[12px] bg-ui-overlay p-4">
                <p className="text-[13px] text-ui-graphite">{AGAINST_PUBLIC_LABEL}</p>
                <p className={cn('text-ui-ink', againstPublicCell(sel.fillVsPublic).kind === 'value' ? 'text-[20px] leading-7 font-semibold tracking-[-0.01em]' : 'text-[14px] leading-snug')}>{againstPublicCell(sel.fillVsPublic).text}</p>
              </div>

              {/* the v1 per-fill score: drawn only for an account whose fills ever carried it (as its columns are) */}
              {noV1 ? null : (
              <div className="flex items-center gap-5 rounded-[12px] bg-ui-overlay p-4">
                {sel.fillScore == null || !sel.fillGrade
                  ? null
                  : <GradeChip grade={sel.fillGrade} size="xl" label={`Grade ${sel.fillGrade}`} />}
                <div className="flex flex-col gap-1">
                  <div data-testid="trade-score-detail" className="text-[1.75rem] leading-9 font-semibold tracking-[-0.025em] text-ui-ink">
                    {sel.fillScore == null
                      ? <ValueState state="not-computed" label="Fill score" size="cell" />
                      : <>{Math.round(sel.fillScore)}<span className="ml-0.5 text-[13px] font-normal tracking-normal text-ui-graphite">/100</span></>}
                  </div>
                  <span className="text-[13px] text-ui-graphite">Fill score</span>
                </div>
              </div>
              )}

              <section aria-labelledby="trade-details">
                <h3 id="trade-details" className="mb-2 text-[15px] font-semibold tracking-[-0.01em] text-ui-ink">Execution details</h3>
                <dl className="divide-y divide-ui-rule rounded-[10px] ring-1 ring-inset ring-ui-rule">
                  {([
                    ['Quantity', sel.quantity != null ? sel.quantity.toFixed(6) : none('Quantity')],
                    ['Execution price', formatPrice(sel.executionPrice) ? `$${formatPrice(sel.executionPrice)}` : none('Execution price')],
                    ...(noV1 ? [] : [['Arrival price', arrival ? `$${arrival}` : none('Arrival price')]]),
                    ['Notional', formatUsd(sel.notionalValue)],
                    [isDemo ? 'Fee (published rate)' : 'Fee', <FeeText key="f" feeUsd={sel.feeUsd} />],
                    ...(noV1 ? [] : [
                      ['Spread', sel.spreadBps != null ? formatSignedBps(sel.spreadBps) : none('Spread')],
                      ['Slippage', sel.slippageBps == null ? none('Slippage') : formatSignedBps(sel.slippageBps)],
                    ]),
                    ['Maker or taker', <RoleBadge key="t" isMaker={sel.isMaker} />],
                  ] as [string, React.ReactNode][]).map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-4 px-3 py-2 text-[13px]">
                      <dt className="text-ui-graphite">{label}</dt>
                      <dd className="text-right tabular-nums text-ui-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {sel.orderId ? (
                <Link href={withParams('/app/orders', isDemo && userId ? `?userId=${userId}` : '', { order: sel.orderId })} className={buttonClass('primary', 'md', 'w-full no-underline')} data-testid="fill-order-link">
                  Open the order’s receipt <ArrowRight aria-hidden="true" />
                </Link>
              ) : null}

              {/* a demo account is read-only: it has no note to write, and says nothing of one */}
              {isDemo ? (sel.note ? <p className="text-[14px] text-ui-ink"><span className="text-ui-graphite">Note: </span>{sel.note}</p> : null) : (
              <section aria-labelledby="trade-note" className="flex flex-col gap-2">
                <h3 id="trade-note" className="text-[15px] font-semibold tracking-[-0.01em] text-ui-ink">Journal note</h3>
                <Field multiline label="Note" value={noteText} onChange={e => setNoteText(e.target.value)} maxLength={500} placeholder="Add a note to this trade" />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-ui-graphite tabular-nums">{noteText.length} / 500</span>
                  <div className="flex items-center gap-3">
                    {noteStatus === 'saved' && <span className="inline-flex items-center gap-1 text-[13px] text-ui-ink"><Check aria-hidden="true" className="size-3.5" />Note stored</span>}
                    {noteStatus === 'error' && <span className="text-[13px] text-ui-danger">Storing the note failed</span>}
                    <Button variant="secondary" size="sm" onClick={saveNote} loading={savingNote}>Save note</Button>
                  </div>
                </div>
              </section>
              )}

              {noV1 ? null : (
              <section aria-labelledby="trade-breakdown">
                <h3 id="trade-breakdown" className="mb-2 text-[15px] font-semibold tracking-[-0.01em] text-ui-ink">Score breakdown</h3>
                <ul className="flex flex-col gap-2.5">
                  {[
                    { label: 'Slippage', score: sel.slippageScore },
                    { label: 'Fees', score: sel.feeScore },
                    { label: 'Timing', score: sel.timingScore },
                    { label: 'Spread', score: sel.exchangeScore },
                  ].map(bar => (
                    <li key={bar.label} className="grid grid-cols-[5rem_1fr_auto] items-center gap-3 text-[13px]">
                      <span className="text-ui-graphite">{bar.label}</span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-ui-overlay">
                        {bar.score == null ? null : <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, bar.score))}%`, background: hueCss(hueShare(bar.score / 100)) }} />}
                      </span>
                      <span className="min-w-6 text-right tabular-nums text-ui-ink">{bar.score == null ? none(bar.label) : Math.round(bar.score)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              )}

              <footer className="flex items-center justify-between gap-3 border-t border-ui-rule pt-4">
                <span className="text-[13px] text-ui-graphite">Trade id <span className="font-ui-mono text-ui-ink">{sel.tradeId.split('-').pop()?.toUpperCase() || sel.tradeId.slice(-8).toUpperCase()}</span></span>
                <div className="flex gap-1">
                  <Button variant="secondary" size="sm" onClick={goToPrev} disabled={currentIndex <= 0} aria-label="Previous trade"><ChevronLeft aria-hidden="true" /></Button>
                  <Button variant="secondary" size="sm" onClick={goToNext} disabled={currentIndex >= sortedTrades.length - 1} aria-label="Next trade"><ChevronRight aria-hidden="true" /></Button>
                </div>
              </footer>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </AppPage>
  )
}

/** No <Suspense> here: the page renders per request, and a boundary around it would be sent as a hidden second copy of the page
 *  (e2e/single-copy.spec.ts). */
export default function Trades() {
  return <TradesContent />
}
