'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Bookmark, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAuth } from '../context/AuthContext'
import { useAccount } from './appshell/useAccount'
import { authFetch } from '../lib/authFetch'
import { apiBase } from '../lib/apiBase'
import {
  describeSavedView, hrefForView, readLocalViews, VIEW_MAX_PER_PAGE, VIEW_NAME_MAX, writeLocalViews, type SavedViewItem, type ViewPage,
} from '../lib/savedViews'
import { buttonClass } from '../ui/buttonClass'

const MESSAGES: Record<string, string> = {
  name_taken: 'A view with this name already exists on this page.',
  view_limit: `At most ${VIEW_MAX_PER_PAGE} views can be stored on a page. Delete one first.`,
  invalid_request: `Give the view a name of 1 to ${VIEW_NAME_MAX} characters.`,
}

/**
 * Saved views of Orders or Fills (server features 2, step 6): "Save this view" keeps the page's filters and period under a name; a saved view
 * is applied by moving to its address. A real account keeps its views on the server (owner-scoped); a demo account keeps them in this browser
 * only. `current` is the page's filters and period as address parameters, built by the page; this component computes nothing from them.
 */
export function SavedViews({ page, current }: { page: ViewPage; current: Record<string, string> }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const { accessToken, refreshAccessToken } = useAuth()
  // the same rule as the pages (useAccount, resolveDashboardMode): a demo account on screen keeps its views in this browser; a signed-in account
  // on its own data keeps them on the server, even when a stale demo id is in the address (review of server features 2, finding 4)
  const account = useAccount()
  const demoId = account.demoId
  const server = account.kind === 'real' && !!accessToken
  const [views, setViews] = useState<SavedViewItem[] | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const refreshRef = useRef(refreshAccessToken)
  useEffect(() => { refreshRef.current = refreshAccessToken })
  const nameId = useId()

  const auth = useCallback(() => ({ accessToken, refreshAccessToken: () => refreshRef.current() }), [accessToken])

  useEffect(() => {
    if (!open) return
    let live = true
    if (server) {
      authFetch(`${apiBase()}/views?page=${page}`, {}, auth())
        .then(async (r) => (r.ok ? ((await r.json().catch(() => null))?.views as SavedViewItem[] | undefined) ?? [] : []))
        .catch(() => [] as SavedViewItem[])
        .then((v) => { if (live) setViews(v) })
    } else if (demoId) setViews(readLocalViews(demoId, page))
    else setViews([])
    return () => { live = false }
  }, [open, server, demoId, page, auth])

  const save = async () => {
    const n = name.trim()
    if (n.length < 1 || n.length > VIEW_NAME_MAX) { setMessage(MESSAGES.invalid_request); return }
    setMessage(null)
    if (server) {
      const r = await authFetch(`${apiBase()}/views`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page, name: n, params: current }) }, auth())
      const body = await r.json().catch(() => null)
      if (!r.ok) { setMessage(body?.error === 'invalid_request' ? 'The view was not stored: a filter in it was not accepted.' : MESSAGES[body?.error as string] ?? 'The view was not stored.'); return }
      setViews((v) => [...(v ?? []), body as SavedViewItem])
    } else if (demoId) {
      const all = readLocalViews(demoId, page)
      if (all.some((v) => v.name === n)) { setMessage(MESSAGES.name_taken); return }
      if (all.length >= VIEW_MAX_PER_PAGE) { setMessage(MESSAGES.view_limit); return }
      const item: SavedViewItem = { id: `local-${Date.now()}-${all.length}`, page, name: n, params: current, createdAt: new Date().toISOString() }
      writeLocalViews(demoId, page, [...all, item])
      setViews([...all, item])
    } else return
    setName('')
  }

  const remove = async (id: string) => {
    if (server) {
      const r = await authFetch(`${apiBase()}/views/${id}`, { method: 'DELETE' }, auth())
      if (!r.ok && r.status !== 404) { setMessage('The view was not deleted.'); return }
    } else if (demoId) writeLocalViews(demoId, page, readLocalViews(demoId, page).filter((v) => v.id !== id))
    setViews((v) => (v ?? []).filter((x) => x.id !== id))
  }

  const apply = (v: SavedViewItem) => { setOpen(false); router.push(hrefForView(pathname, page, v.params, new URLSearchParams(sp.toString()))) }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={buttonClass('secondary', 'sm')} data-testid="saved-views-trigger"><Bookmark aria-hidden="true" /> Views</PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} data-app className="w-80 max-w-[calc(100vw-24px)] p-3" data-testid="saved-views">
        <p className="mb-2 text-[13px] text-ui-graphite">{server ? 'Kept on your account.' : 'Kept in this browser only.'}</p>
        {views === null ? <p className="text-[14px] text-ui-graphite" role="status">Loading the views.</p>
          : views.length === 0 ? <p className="text-[14px] text-ui-graphite" data-testid="saved-views-empty">No view has been stored on this page.</p> : (
            <ul className="mb-3 flex flex-col divide-y divide-ui-rule" data-testid="saved-views-list">
              {views.map((v) => (
                <li key={v.id} className="flex items-start gap-2 py-2" data-view={v.name}>
                  <button type="button" onClick={() => apply(v)} className="min-w-0 flex-1 text-left pointer-coarse:min-h-11">
                    <span className="block truncate text-[14px] font-medium text-ui-ink">{v.name}</span>
                    <span className="block text-[12px] text-ui-graphite">{describeSavedView(page, v.params)}</span>
                  </button>
                  <button type="button" onClick={() => void remove(v.id)} aria-label={`Delete the view ${v.name}`} className="grid size-8 shrink-0 place-items-center rounded-md text-ui-graphite hover:bg-ui-overlay hover:text-ui-ink pointer-coarse:size-11"><X aria-hidden="true" className="size-4" /></button>
                </li>
              ))}
            </ul>
          )}
        <div className="flex flex-col gap-2 border-t border-ui-rule pt-3">
          <label htmlFor={nameId} className="text-[13px] text-ui-graphite">Name for the current filters and period</label>
          <div className="flex gap-2">
            <input id={nameId} value={name} onChange={(e) => setName(e.target.value)} maxLength={VIEW_NAME_MAX} onKeyDown={(e) => { if (e.key === 'Enter') void save() }}
              className="h-9 min-w-0 flex-1 rounded-lg bg-ui-raised px-3 text-[14px] text-ui-ink ring-1 ring-inset ring-ui-edge pointer-coarse:h-11" />
            <button type="button" onClick={() => void save()} disabled={!name.trim()} className={buttonClass('primary', 'sm')}>Save</button>
          </div>
          {message ? <p role="alert" className="text-[13px] text-ui-danger" data-testid="saved-views-message">{message}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}
