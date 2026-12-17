'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiBase } from '../../lib/apiBase'
import { barRows, describeHeadline, gradeView } from '../../dashboard/headline'
import { costByDayView } from '../../dashboard/costByDayView'
import { kpiTiles } from '../../dashboard/tiles'
import { ledgerRows } from '../../dashboard/ordersTable'
import { costliest } from '../../dashboard/useLedger'
import { phaseOf, runAttempts, type Phase } from './loadMachine'

type Json = { status: number; body: unknown }
interface Raw { orders: unknown; v2: Json; days: unknown; ledger: unknown }

async function get(path: string, signal: AbortSignal): Promise<Json> {
  const r = await fetch(`${apiBase()}${path}`, { signal })
  return { status: r.status, body: await r.json().catch(() => null) }
}

/**
 * The Home screen's data for the prototypes: the same four public routes the production Home reads (orders-summary, v2, cost-by-day,
 * orders-ledger), read through the production view models (headline, tiles, cost-by-day, costliest). Nothing is computed here: the
 * browser formats, orders and selects served values. The loading rule of DIRECTION.md 5.3 applies to the whole screen (no saved copy
 * here: at 8 s the app screen says what it is waiting for and offers Retry, as the spec says for app screens).
 */
export function useHomeData(userId: string) {
  const [raw, setRaw] = useState<Raw | null>(null)
  const [failed, setFailed] = useState(false)
  const [start, setStart] = useState(0)
  const [now, setNow] = useState(0)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const cancel = new AbortController()
    const q = `?userId=${userId}`
    setRaw(null); setFailed(false); setStart(Date.now()); setNow(Date.now())
    void runAttempts(async (signal) => {
      const [orders, v2, days, ledger] = await Promise.all([
        get(`/audit/orders-summary${q}`, signal), get(`/audit/v2${q}`, signal), get(`/audit/cost-by-day${q}`, signal), get(`/audit/orders-ledger${q}`, signal),
      ])
      if (orders.status !== 200) throw new Error('orders-summary')
      return { orders: orders.body, v2, days: days.status === 200 ? days.body : null, ledger: ledger.status === 200 ? ledger.body : null } as Raw
    }, cancel.signal).then((r) => {
      if (cancel.signal.aborted) return
      if (r.ok) setRaw(r.value); else setFailed(true)
    })
    return () => cancel.abort()
  }, [userId, nonce])

  const waiting = !raw && !failed
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [waiting])

  const phase: Phase = phaseOf({ elapsedMs: raw || failed ? 0 : Math.max(0, now - start), answer: raw ? 'live' : failed ? 'failed' : 'pending', hasSaved: false })

  const view = useMemo(() => {
    if (!raw) return null
    const headline = describeHeadline(raw.orders, true)
    const grade = gradeView(raw.v2.status, raw.v2.body)
    const band = ((raw.v2.body as { result?: { band?: [number, number] | null } } | null)?.result?.band) ?? null
    const rows = ledgerRows(raw.ledger)
    return {
      headline, grade,
      tiles: kpiTiles(headline, raw.orders, grade, band),
      days: costByDayView(raw.days),
      bars: barRows(raw.orders, true),
      top: rows ? costliest(rows, 6) : [],
    }
  }, [raw])

  const retry = useCallback(() => setNonce((n) => n + 1), [])
  return { phase, view, retry }
}
