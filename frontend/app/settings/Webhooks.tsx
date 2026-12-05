'use client'

import { useCallback, useEffect, useState } from 'react'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Field } from '../ui/Field'
import {
  attemptLine, createWebhook, deleteWebhook, deliverySummary, listDeliveries, listWebhooks, sendTestEvent, urlProblem,
  WEBHOOK_EVENT_LABELS, type Delivery, type WebhookEndpointView,
} from '../lib/webhooks'

type Auth = { accessToken: string | null; refreshAccessToken: () => Promise<string | null> }

/**
 * Settings > Webhooks (order of 2026-12-05, C2): the account's endpoints, a form to add one (https only; the server refuses private
 * addresses), the signing secret shown once, a "Send test event" button per endpoint, and the delivery log with every attempt's time, HTTP
 * status and duration. The page computes nothing: it shows what the server stored.
 */
export function Webhooks({ auth }: { auth: Auth }) {
  const [endpoints, setEndpoints] = useState<WebhookEndpointView[]>([])
  const [events, setEvents] = useState<string[]>(['sync.completed', 'audit.ready'])
  const [limit, setLimit] = useState(5)
  const [deliveries, setDeliveries] = useState<Delivery[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [url, setUrl] = useState('')
  const [picked, setPicked] = useState<string[]>(['sync.completed', 'audit.ready'])
  const [urlError, setUrlError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)   // shown once, in this tab only; never stored by the page

  const refresh = useCallback(async () => {
    const [l, d] = await Promise.all([listWebhooks(auth), listDeliveries(auth)])
    if (l.ok) { setEndpoints(l.endpoints); setEvents(l.events); setLimit(l.limit); setLoadError(false) } else setLoadError(true)
    if (d.ok) setDeliveries(d.deliveries)
    setLoaded(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.accessToken])
  useEffect(() => { void refresh() }, [refresh])

  const onAdd = async () => {
    setBusy(true); setUrlError(undefined); setNote(null)
    const r = await createWebhook({ url: url.trim(), events: picked }, auth)
    if (r.ok) { setSecret(r.secret); setUrl(''); await refresh() }
    else if (r.error === 'url_not_allowed') setUrlError(urlProblem(r.reason))
    else if (r.error === 'too_many_endpoints') setNote(`An account can have ${limit} endpoints. Remove one first.`)
    else setNote('The endpoint could not be added.')
    setBusy(false)
  }
  const onDelete = async (id: string) => {
    setBusy(true); setNote(null)
    const r = await deleteWebhook(id, auth)
    setNote(r.ok ? 'The endpoint was removed.' : 'The endpoint could not be removed.')
    await refresh(); setBusy(false)
  }
  const onTest = async (id: string) => {
    setBusy(true); setNote(null)
    const r = await sendTestEvent(id, auth)
    setNote(r.ok ? 'A test event was queued. Its delivery appears in the log below.' : r.error === 'too_many_pending_tests' ? 'Five test events are already waiting for this endpoint.' : 'The test event could not be queued.')
    await refresh(); setBusy(false)
    // the delivery runs in the background: look again shortly
    setTimeout(() => { void refresh() }, 2500)
  }
  const host = (id: string) => endpoints.find((e) => e.id === id)?.url ?? 'a removed endpoint'

  if (loaded && loadError) return <p className="text-[14px] text-ui-graphite" role="alert">The webhooks could not be read.</p>
  return (
    <div className="flex flex-col gap-6" data-testid="webhooks">
      {secret && (
        <div role="alert" className="rounded-xl bg-ui-overlay p-4 ring-1 ring-inset ring-ui-rule">
          <p className="text-[14px] font-semibold text-ui-ink">Copy this signing secret now. It is not shown again.</p>
          <pre data-testid="new-webhook-secret" className="mt-2 overflow-x-auto whitespace-pre-wrap break-all font-ui-mono text-[13px] text-ui-ink">{secret}</pre>
          <Button className="mt-3" variant="secondary" onClick={() => setSecret(null)}>I have copied it</Button>
        </div>
      )}
      {note && <Banner kind="info" title={note} />}

      {endpoints.length > 0 && (
        <ul className="flex flex-col" data-testid="webhook-endpoints">
          {endpoints.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-ui-rule py-3 text-[14px]">
              <span className="min-w-0">
                <code className="block break-all font-ui-mono text-[13px] text-ui-ink">{e.url}</code>
                <span className="block text-ui-graphite">{e.events.map((x) => WEBHOOK_EVENT_LABELS[x] ?? x).join(', ')}. Added {e.createdAt.slice(0, 10)}.</span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => onTest(e.id)}>Send test event</Button>
                <ConfirmDialog trigger="Remove" title="Remove this endpoint?" disabled={busy}
                  description="FillScore stops sending events to it. Deliveries already queued for it end as failed." confirmLabel="Remove endpoint" onConfirm={() => onDelete(e.id)} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {loaded && endpoints.length === 0 && <p className="text-[14px] text-ui-graphite" data-testid="webhooks-empty">No endpoints yet.</p>}

      <div className="flex max-w-xl flex-col gap-4">
        <Field id="webhook-url" label="Endpoint address" type="url" placeholder="https://example.com/fillscore-webhook" error={urlError}
          hint="https only. Addresses on a private or local network are refused." value={url} onChange={(e) => setUrl(e.target.value)} />
        <fieldset className="flex flex-col gap-1">
          <legend className="text-[14px] font-medium text-ui-ink">Events to send</legend>
          {events.map((ev) => (
            <label key={ev} className="flex min-h-10 items-center gap-3 py-1 text-[14px] text-ui-ink pointer-coarse:min-h-11">
              <input type="checkbox" className="h-4 w-4" checked={picked.includes(ev)}
                onChange={(e) => setPicked((cur) => (e.target.checked ? [...cur, ev] : cur.filter((x) => x !== ev)))} />
              <span><span className="font-medium">{WEBHOOK_EVENT_LABELS[ev] ?? ev}</span> <code className="font-ui-mono text-[13px] text-ui-graphite">{ev}</code></span>
            </label>
          ))}
        </fieldset>
        <div>
          <Button disabled={busy || url.trim().length === 0 || picked.length === 0 || endpoints.length >= limit} onClick={onAdd}>Add endpoint</Button>
        </div>
        <p className="text-sm text-ui-graphite">Each request is signed. How to check the signature is in the <a className="underline" href="/docs/webhooks">webhook guide</a>.</p>
      </div>

      <section aria-labelledby="webhook-log-title">
        <h3 id="webhook-log-title" className="text-[15px] font-semibold text-ui-ink">Delivery log</h3>
        <p className="text-sm text-ui-graphite">The last 100 deliveries. Each line is one attempt: its time, the HTTP status the endpoint answered with, and how long it took. The answer itself is not kept.</p>
        {deliveries.length === 0 ? <p className="mt-2 text-[14px] text-ui-graphite" data-testid="deliveries-empty">No deliveries yet.</p> : (
          <ul data-testid="webhook-deliveries" className="mt-2 flex max-h-96 flex-col overflow-auto rounded-lg bg-ui-overlay p-3">
            {deliveries.map((d) => (
              <li key={d.id} className="border-b border-ui-rule py-2 last:border-b-0">
                <p className="text-[14px] text-ui-ink"><span className="font-medium">{WEBHOOK_EVENT_LABELS[d.event] ?? d.event}</span>, {d.createdAt.slice(0, 10)}: {deliverySummary(d)}</p>
                <p className="break-all font-ui-mono text-[12px] text-ui-graphite">{host(d.endpointId)}</p>
                {d.attempts.map((a, i) => <p key={i} className="whitespace-pre-wrap break-all font-ui-mono text-[13px] leading-6 text-ui-ink">{attemptLine(a)}</p>)}
              </li>
            ))}
          </ul>
        )}
        <Button className="mt-2" variant="secondary" onClick={() => void refresh()}>Refresh the log</Button>
      </section>
    </div>
  )
}
