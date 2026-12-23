'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { CalendarDays } from 'lucide-react'
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAuth } from '../../context/AuthContext'
import { authFetch } from '../../lib/authFetch'
import { apiBase } from '../../lib/apiBase'
import { periodFromParams, periodWords, type PeriodState } from '../../lib/period'
import { buildQuery } from '../../utils/queryBuilder'
import { useAccount } from './useAccount'
import type { MonthsState } from './PeriodBody'

// The panel and the phone sheet load when the picker first opens (Vaul and the calendar library stay out of every page's first load).
const PeriodBody = dynamic(() => import('./PeriodBody'), { ssr: false, loading: () => <p className="text-[13px] text-ui-graphite" role="status">Loading.</p> })
const PeriodSheet = dynamic(() => import('./PeriodSheet'), { ssr: false })

/** The period lives in the address: ?from=2024-01-01&to=2024-02-01&compare=previous (from inclusive, to exclusive, UTC dates). */
export const periodParsers = { from: parseAsString, to: parseAsString, compare: parseAsStringLiteral(['previous'] as const) }

const MQ_PHONE = '(max-width: 639px)'
const subscribePhone = (cb: () => void) => { const m = window.matchMedia(MQ_PHONE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }
const isPhone = () => window.matchMedia(MQ_PHONE).matches

/** The period now in the address. */
export function usePeriod(): [PeriodState, (p: PeriodState) => void] {
  const [q, setQ] = useQueryStates(periodParsers, { history: 'push' })
  const value = periodFromParams((k) => (q as Record<string, string | null>)[k] ?? null)
  const set = useCallback((p: PeriodState) => {
    void setQ(p.from && p.to ? { from: p.from, to: p.to, compare: p.compare ? 'previous' : null } : { from: null, to: null, compare: null })
  }, [setQ])
  return [value, set]
}

/**
 * The page header's period control (replaces the disabled label): a popover on a desktop, a bottom sheet on a phone, with Whole history,
 * each calendar month that holds orders (served by GET /audit/order-months), a custom range and the switch that compares with the
 * previous period. The choice is kept in the address (nuqs), so a link carries it and Back returns to the one before.
 */
export function PeriodPicker({ whole }: { whole: string | null }) {
  const account = useAccount()
  const { accessToken, refreshAccessToken } = useAuth()
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false)
  const [value, setValue] = usePeriod()
  const [open, setOpen] = useState(false)
  const [months, setMonths] = useState<MonthsState>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!open || account.kind === 'none') return
    let live = true
    setMonths('loading')
    const mode = account.kind === 'real' ? 'real' : 'demo'
    const url = `${apiBase()}/audit/order-months${buildQuery(mode, account.demoId)}`
    const req = mode === 'real' ? authFetch(url, {}, { accessToken, refreshAccessToken }) : fetch(url)
    req.then(async (r) => (r.ok ? ((await r.json().catch(() => null)) as { months?: unknown } | null) : null))
      .then((b) => { if (live) setMonths(Array.isArray(b?.months) ? (b!.months as Exclude<MonthsState, string>) : 'error') })
      .catch(() => { if (live) setMonths('error') })
    return () => { live = false }
  }, [open, attempt, account.kind, account.demoId, accessToken, refreshAccessToken])

  const select = (p: PeriodState, close: boolean) => { setValue(p); if (close) setOpen(false) }
  const body = <PeriodBody value={value} wholeLabel={whole} months={months} onSelect={select} onClose={() => setOpen(false)} onRetry={() => setAttempt((n) => n + 1)} />
  const label = periodWords(value)
  const trigger = (
    <button type="button" data-testid="header-period" aria-haspopup="dialog" aria-expanded={open}
      onClick={phone ? () => setOpen(true) : undefined}
      className="inline-flex min-h-9 items-center gap-2 rounded-[10px] border border-ui-rule bg-ui-raised shadow-ui px-3 text-sm font-medium text-ui-ink hover:bg-ui-overlay pointer-coarse:min-h-11">
      <CalendarDays aria-hidden="true" className="size-4" />
      <span><span className="sr-only">Period: </span>{label}{value.compare ? <span className="text-ui-graphite">, compared</span> : null}</span>
    </button>
  )
  if (phone) return <>{trigger}{open ? <PeriodSheet open onOpenChange={setOpen}>{body}</PeriodSheet> : null}</>
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {/* a long history lists many months: the panel is as tall as the room the browser leaves it and scrolls inside (break-ui, 120 months) */}
      <PopoverContent data-app align="end" collisionPadding={8} className="max-h-[var(--radix-popover-content-available-height)] w-[min(340px,calc(100vw-32px))] overflow-y-auto border border-ui-rule bg-ui-raised p-3 text-ui-ink">{body}</PopoverContent>
    </Popover>
  )
}
