'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiBase } from '../../lib/apiBase'
import { describeHeadline, gradeView } from '../../dashboard/headline'
import { phaseOf, runAttempts, type Answer, type Phase } from './loadMachine'
import { savedCards, type CardData } from './savedCopy'

export const DEMOS = [
  { id: 'demo-disciplined', name: 'Limit orders, daytime' },
  { id: 'demo-moderate', name: 'Mixed orders, mixed hours' },
  { id: 'demo-aggressive', name: 'Market orders, night' },
] as const

export interface CardState {
  id: string
  name: string
  phase: Phase
  /** What the card prints: the live answer, else (saved-copy, not-loaded) the saved copy; null while loading or waking. */
  data: CardData | null
  /** True when `data` is the saved copy: the card must say so. */
  saved: boolean
  retry: () => void
}

async function fetchCard(id: string, signal: AbortSignal): Promise<CardData> {
  const q = `?userId=${id}`
  const [v2, orders] = await Promise.all([
    fetch(`${apiBase()}/audit/v2${q}`, { signal }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) })),
    fetch(`${apiBase()}/audit/orders-summary${q}`, { signal }).then(async (r) => { if (!r.ok) throw new Error(`orders-summary ${r.status}`); return r.json() }),
  ])
  if (v2.status !== 200 && v2.status !== 404) throw new Error(`v2 ${v2.status}`)
  return { grade: gradeView(v2.status, v2.body), headline: describeHeadline(orders, true) }
}

/**
 * The three demo cards under the loading rule of DIRECTION.md 5.3. One request to the API's health route on mount starts a sleeping
 * server while the visitor reads the hero; each card then runs up to three attempts (25 s each); the saved copy appears at 8 s,
 * labelled as saved; a live answer replaces it; three failed attempts end in "not loaded" with a Retry.
 */
export function useDemoCards(): CardState[] {
  const saved = useMemo(() => savedCards(), [])
  const [answers, setAnswers] = useState<Record<string, { answer: Answer; data: CardData | null }>>({})
  const [start, setStart] = useState<Record<string, number>>({})
  const [now, setNow] = useState(0)

  useEffect(() => { void fetch(`${apiBase()}/health`, { cache: 'no-store' }).catch(() => undefined) }, [])

  useEffect(() => {
    const cancel = new AbortController()
    for (const d of DEMOS) {
      setStart((s) => ({ ...s, [d.id]: Date.now() }))
      void runAttempts((signal) => fetchCard(d.id, signal), cancel.signal).then((r) => {
        if (cancel.signal.aborted) return
        setAnswers((a) => ({ ...a, [d.id]: r.ok ? { answer: 'live', data: r.value } : { answer: 'failed', data: null } }))
      })
    }
    return () => cancel.abort()
    // once per mount; retry() restarts one card
  }, [])

  const retryRef = useRef<Record<string, AbortController>>({})
  const retry = useCallback((id: string) => {
    retryRef.current[id]?.abort()
    const ctl = new AbortController()
    retryRef.current[id] = ctl
    setStart((s) => ({ ...s, [id]: Date.now() }))
    setAnswers((a) => { const rest = { ...a }; delete rest[id]; return rest })
    void runAttempts((signal) => fetchCard(id, signal), ctl.signal).then((r) => {
      if (ctl.signal.aborted) return
      setAnswers((a) => ({ ...a, [id]: r.ok ? { answer: 'live', data: r.value } : { answer: 'failed', data: null } }))
    })
  }, [])

  const pending = DEMOS.some((d) => !answers[d.id])
  useEffect(() => {
    if (!pending) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [pending])

  return DEMOS.map((d) => {
    const a = answers[d.id]
    const elapsedMs = a ? 0 : now && start[d.id] ? Math.max(0, now - start[d.id]) : 0
    const phase = phaseOf({ elapsedMs, answer: a?.answer ?? 'pending', hasSaved: !!saved[d.id] })
    const usesSaved = phase === 'saved-copy' || phase === 'not-loaded'
    return { id: d.id, name: d.name, phase, data: phase === 'live' ? a!.data : usesSaved ? saved[d.id] ?? null : null, saved: usesSaved, retry: () => retry(d.id) }
  })
}
