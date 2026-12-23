'use client'

import { useCallback, useEffect, useState } from 'react'

export type Json = { status: number; body: unknown }
export type Request = (path: string) => Promise<Json>
export type Served = { state: 'loading' } | { state: 'error' } | { state: 'ready'; body: unknown }

/** How long a card waits before it says the request got no answer. The answer is still shown if it comes later. */
export const SERVED_TIMEOUT_MS = 20_000

/**
 * One GET behind one card. `initial` is the answer the server already sent with the page for the first path: it is shown at once and
 * nothing is requested. Otherwise the card loads, and it always ends in an answer or in an error with a way to try again: a request
 * that gets no answer becomes an error at the time limit (Home's "Costliest orders" had none and kept its grey bars, 2026-12-23).
 * An answer is only ever shown for the path it was asked for.
 */
export function useServed(request: Request, path: string, initial?: unknown): [Served, () => void] {
  const [first] = useState(() => (initial === undefined || initial === null ? null : { path, body: initial }))
  const [answer, setAnswer] = useState<{ path: string; served: Served } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const sent = first?.path === path
  useEffect(() => {
    if (sent) return
    let live = true
    const put = (served: Served) => { if (live) setAnswer({ path, served }) }
    const timer = setTimeout(() => put({ state: 'error' }), SERVED_TIMEOUT_MS)
    request(path)
      .then((r) => put(r.status === 200 && r.body !== null && r.body !== undefined ? { state: 'ready', body: r.body } : { state: 'error' }))
      .catch(() => put({ state: 'error' }))
      .finally(() => clearTimeout(timer))
    return () => { live = false; clearTimeout(timer) }
  }, [request, path, attempt, sent])
  const retry = useCallback(() => { setAnswer(null); setAttempt((n) => n + 1) }, [])
  if (sent) return [{ state: 'ready', body: first.body }, retry]
  return [answer && answer.path === path ? answer.served : { state: 'loading' }, retry]
}
