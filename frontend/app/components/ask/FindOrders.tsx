'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Banner } from '../../ui/Banner'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { WakingNote } from './WakingNote'
import { describePlan, editPlan, PLAN_COPY, type PlanEdit, type PlanView } from '../../lib/queryPlan/planView'

export const PLAN_CHIPS = [
  'Market orders that cost more than the median',
  'My costliest orders',
  'Orders on BTCUSDT between UTC hours 8 and 16',
] as const
const LIMITS = [10, 20, 50, 100, 200]
const SORTS: Array<[string, string]> = [['total_bps:desc', 'Costliest first'], ['total_bps:asc', 'Cheapest first'], ['cost_usd:desc', 'Largest cost in USD first'], ['cost_usd:asc', 'Smallest cost in USD first'], ['time:desc', 'Newest first'], ['time:asc', 'Oldest first'],
  ['notional:desc', 'Largest notional first'], ['notional:asc', 'Smallest notional first']]

/**
 * "Find orders" (F03). A question becomes a typed plan (one model call that sees only the question); the plan is shown in words with chips and
 * run by code over the stored measurements. A chip can be removed and the limit, sort and side changed: the edited plan is run through the
 * same route with no question, so no model is called again. Demo accounts and visitors read the synthetic demo orders; a signed-in account
 * sends its token and reads only its own orders.
 */
export function FindOrders({ mlBaseUrl, accessToken, demoId, testId = 'find-orders', onOpenOrder }: { mlBaseUrl: string; accessToken?: string | null; demoId: string; testId?: string;
  /** Opens an order's receipt; without it the order ids are plain text. */ onOpenOrder?: (orderId: string, symbol?: string) => void }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<PlanView | null>(null)

  const call = async (payload: { question: string } | { plan: Record<string, unknown> }) => {
    setBusy(true)
    try {
      const res = await fetch(`${mlBaseUrl}/ml/query/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify(accessToken ? payload : { ...payload, userId: demoId }),
      })
      setView(describePlan(res.status, await res.json().catch(() => null)))
    } catch {
      setView(describePlan(0, null))
    } finally {
      setBusy(false)
    }
  }
  const send = (text: string) => { const q = text.trim(); if (q && !busy) { setView(null); void call({ question: q }) } }
  const edit = (e: PlanEdit) => { if (view?.plan && !busy) void call({ plan: editPlan(view.plan, e) }) }

  const plan = view?.plan as { limit?: number; sort?: { by: string; direction: string }; side?: string } | null | undefined
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <p className="text-[15px] text-ui-graphite">{PLAN_COPY.hint}</p>
      <div className="flex max-w-[760px] flex-wrap items-end gap-3">
        <Field label="Find orders" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder={PLAN_COPY.placeholder}
          onKeyDown={(e) => { if (e.key === 'Enter') send(question) }} disabled={busy} className="min-w-64 flex-1" />
        <Button onClick={() => send(question)} disabled={!question.trim()} loading={busy} data-testid="plan-ask">{busy ? 'Asking…' : 'Find'}</Button>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
        {PLAN_CHIPS.map((q) => (
          <li key={q} className="max-w-full">
            <button type="button" disabled={busy} onClick={() => { setQuestion(q); send(q) }} data-testid="plan-suggestion"
              className="min-h-11 max-w-full rounded-[10px] border border-ui-rule bg-ui-raised px-3.5 py-2 text-left text-[14px] font-medium text-ui-ink shadow-ui hover:bg-ui-overlay disabled:opacity-60">{q}</button>
          </li>
        ))}
      </ul>

      <WakingNote busy={busy} />
      {view?.error ? <div className="max-w-[640px]" data-testid="plan-error"><Banner kind="refused" title={view.error} /></div> : null}
      {view && (view.state === 'refused' || view.state === 'invalid') ? (
        <div className="max-w-[640px]" data-testid="plan-refused">
          <Banner kind="info" title={view.headline ?? ''}>
            {view.fields.length ? <span className="font-mono text-[13px]">{view.fields.join(', ')}</span> : null}
            {view.code && view.state === 'invalid' ? <span className="block font-mono text-[13px]">{view.code}</span> : null}
          </Banner>
        </div>
      ) : null}

      {view?.state === 'result' ? (
        <section className="flex flex-col gap-3" aria-label="Plan and result" data-testid="plan-result">
          <p className="max-w-[68ch] text-[16px] leading-[1.6] text-ui-ink" data-testid="plan-words">{view.inWords}</p>
          <ul className="flex flex-wrap items-center gap-2" aria-label="Plan">
            {view.chips.map((c) => (
              <li key={c.id} data-testid="plan-chip" data-chip={c.id} className="inline-flex items-center gap-1 rounded-full border border-ui-edge px-3 py-1 text-[14px] text-ui-ink">
                {c.label}
                {c.id !== 'limit' ? (
                  <button type="button" aria-label={`Remove ${c.label}`} disabled={busy} onClick={() => edit({ kind: 'remove', id: c.id })}
                    className="inline-flex size-6 items-center justify-center rounded-full hover:bg-ui-overlay pointer-coarse:size-11"><X aria-hidden="true" className="size-3.5" /></button>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3 text-[14px]">
            <label className="flex flex-col gap-1">Sort
              <select data-testid="plan-sort" value={plan?.sort ? `${plan.sort.by}:${plan.sort.direction}` : 'time:desc'} disabled={busy}
                onChange={(e) => { const [by, direction] = e.target.value.split(':'); edit({ kind: 'sort', by, direction: direction as 'asc' | 'desc' }) }}
                className="h-10 rounded-[10px] bg-ui-raised px-2 ring-1 ring-inset ring-ui-edge pointer-coarse:h-11">
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">Show at most
              <select data-testid="plan-limit" value={String(plan?.limit ?? 20)} disabled={busy} onChange={(e) => edit({ kind: 'limit', value: Number(e.target.value) })}
                className="h-10 rounded-[10px] bg-ui-raised px-2 ring-1 ring-inset ring-ui-edge pointer-coarse:h-11">
                {LIMITS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <ul className="flex max-w-[68ch] flex-col gap-1 text-[15px] text-ui-ink" data-testid="plan-summary">
            {view.summary.map((s) => <li key={s}>{s}</li>)}
          </ul>
          {view.rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-[14px]" data-testid="plan-table">
                <thead><tr className="border-b border-ui-rule text-ui-graphite">{['Order', 'Symbol', 'Side', 'Type', 'Created', 'Notional', 'Total cost', 'Cost in USD'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {view.rows.map((r) => (
                    <tr key={r.id}><td className="border-b border-ui-rule px-3 py-2 font-mono text-[13px]">
                      {onOpenOrder ? <button type="button" onClick={() => onOpenOrder(r.id, r.symbol || undefined)} aria-label={`Open the receipt of order ${r.id}`}
                        className="min-h-6 text-left underline decoration-ui-edge underline-offset-4 hover:decoration-current pointer-coarse:min-h-11">{r.id}</button> : r.id}</td><td className="border-b border-ui-rule px-3 py-2">{r.symbol}</td><td className="border-b border-ui-rule px-3 py-2">{r.side}</td>
                      <td className="border-b border-ui-rule px-3 py-2">{r.type}</td><td className="border-b border-ui-rule px-3 py-2">{r.when}</td><td className="border-b border-ui-rule px-3 py-2 tabular-nums">{r.notional}</td>
                      <td className="border-b border-ui-rule px-3 py-2 tabular-nums">{r.totalBps}</td><td className="border-b border-ui-rule px-3 py-2 tabular-nums">{r.costUsd}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}
      {view?.provenance ? <p className="text-[13px] text-ui-graphite" data-testid="plan-provenance">{view.provenance}</p> : null}
    </div>
  )
}
