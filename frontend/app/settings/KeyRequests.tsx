'use client'

import { useState } from 'react'
import { listKeyRequests, requestLine, type KeyRequestRow } from '../lib/apiKeys'

type Auth = { accessToken: string | null; refreshAccessToken: () => Promise<string | null> }

/** The last 100 requests made with one key (time, route, status, latency), read from the server when the list is opened. */
export function KeyRequests({ id, auth }: { id: string; auth: Auth }) {
  const [rows, setRows] = useState<KeyRequestRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const load = async () => {
    const r = await listKeyRequests(id, auth)
    if (r.ok) { setRows(r.requests); setFailed(false) } else setFailed(true)
  }
  return (
    <details className="w-full" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open && rows === null) void load() }}>
      <summary className="flex min-h-10 cursor-pointer items-center text-[14px] font-medium text-ui-ink pointer-coarse:min-h-11">Recent requests</summary>
      {failed ? <p className="text-[14px] text-ui-graphite">The requests could not be read.</p>
        : rows === null ? <p role="status" className="text-[14px] text-ui-graphite">Loading the requests.</p>
        : rows.length === 0 ? <p className="text-[14px] text-ui-graphite" data-testid="key-requests-empty">No requests made with this key yet.</p>
        : (
          <ol data-testid="key-requests" className="mt-1 max-h-64 overflow-auto rounded-lg bg-ui-overlay p-3 font-ui-mono text-[13px] leading-6 text-ui-ink">
            {rows.map((r, i) => <li key={`${r.at}-${i}`} className="whitespace-pre-wrap break-all">{requestLine(r)}</li>)}
          </ol>
        )}
    </details>
  )
}
