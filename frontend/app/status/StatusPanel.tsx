'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { authFetch } from '../lib/authFetch'
import { apiBase } from '../lib/apiBase'
import { describeAccountStatus, describeSources, STATUS_NOTE, type AccountStatus, type Sources } from './statusView'

const STATE_MARK: Record<string, string> = { reachable: 'Reachable', paused: 'Paused', unreachable: 'Unreachable', 'no-pause': 'No pause', unknown: 'Not read' }

/** The Status page's body: each venue as measured when the page loaded, then (signed in) the account's last sync per connection. */
export function StatusPanel() {
  const { accessToken, isLoading, refreshAccessToken } = useAuth()
  const [sources, setSources] = useState<Sources>({ rows: [], unreadable: null })
  const [account, setAccount] = useState<AccountStatus | null>(null)
  const [loaded, setLoaded] = useState(false)
  const refreshRef = useRef(refreshAccessToken)
  useEffect(() => { refreshRef.current = refreshAccessToken })

  useEffect(() => {
    let current = true
    fetch(`${apiBase()}/preflight/exchanges`, { cache: 'no-store' })
      .then(async (r) => describeSources(r.status, await r.json().catch(() => null)))
      .catch(() => describeSources(0, null))
      .then((s) => { if (current) { setSources(s); setLoaded(true) } })
    return () => { current = false }
  }, [])

  useEffect(() => {
    if (isLoading) return
    let current = true
    if (!accessToken) { setAccount(describeAccountStatus(401, null)); return () => { current = false } }
    authFetch(`${apiBase()}/account/status`, {}, { accessToken, refreshAccessToken: () => refreshRef.current() })
      .then(async (r) => describeAccountStatus(r.status, await r.json().catch(() => null)))
      .catch(() => describeAccountStatus(0, null))
      .then((a) => { if (current) setAccount(a) })
    return () => { current = false }
  }, [accessToken, isLoading])

  return (
    <>
      <section aria-labelledby="sources" className="mt-10">
        <h2 id="sources" className="text-[22px] font-bold tracking-[-0.015em] text-ui-ink">Exchanges</h2>
        <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-ui-graphite">{STATUS_NOTE}</p>
        {!loaded ? <p className="mt-4 text-[14px] text-ui-graphite" role="status">Taking the readings.</p>
          : sources.unreadable ? <p className="mt-4 text-[14px] text-ui-graphite" data-testid="status-unreadable">{sources.unreadable}</p> : (
            <ul className="mt-4 flex flex-col" data-testid="status-sources">
              {sources.rows.map((r) => (
                <li key={r.key} data-source={r.key} data-state={r.state} className="grid gap-x-6 gap-y-1 border-t border-ui-rule py-4 last:border-b sm:grid-cols-[220px_minmax(0,1fr)]">
                  <h3 className="text-[16px] font-semibold text-ui-ink">{r.name}</h3>
                  <div>
                    <p className="text-[15px] text-ui-ink"><span className="sr-only">{STATE_MARK[r.state]}: </span>{r.text}</p>
                    {r.at ? <p className="text-[13px] text-ui-graphite">Read <time>{r.at}</time></p> : null}
                    {r.note ? <p className="text-[13px] text-ui-graphite">{r.note}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-labelledby="account-status" className="mt-14">
        <h2 id="account-status" className="text-[22px] font-bold tracking-[-0.015em] text-ui-ink">Your account</h2>
        {account === null ? <p className="mt-4 text-[14px] text-ui-graphite" role="status">Reading your account.</p>
          : account.signedOut ? (
            <p className="mt-2 text-[15px] text-ui-graphite" data-testid="status-signed-out">{account.signedOut} <Link href="/login" className="text-ui-ink underline underline-offset-4">Log in</Link></p>
          ) : account.unreadable ? <p className="mt-2 text-[14px] text-ui-graphite" data-testid="status-account-unreadable">{account.unreadable}</p> : (
            <div data-testid="status-account">
              {account.empty ? <p className="mt-2 text-[15px] text-ui-graphite">{account.empty}</p> : (
                <ul className="mt-4 flex flex-col">
                  {account.connections.map((c) => (
                    <li key={c.key} data-connection={c.key} className="grid gap-x-6 gap-y-1 border-t border-ui-rule py-4 last:border-b sm:grid-cols-[220px_minmax(0,1fr)]">
                      <h3 className="text-[16px] font-semibold text-ui-ink">{c.name}</h3>
                      <div><p className="text-[15px] text-ui-ink">{c.text}</p>{c.note ? <p className="text-[13px] text-ui-graphite">{c.note}</p> : null}</div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 text-[15px] text-ui-ink" data-testid="status-measurement">{account.measurement}</p>
            </div>
          )}
      </section>
    </>
  )
}
