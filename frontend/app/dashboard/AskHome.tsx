'use client'

import Link from 'next/link'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { describeAsk, type AskView } from './askView'
import { recordedAnswers, type RecordedAnswer, type RecordedDoc } from './askRecorded'
import { Fold } from '../ui/Fold'
import { Card, Skeleton } from '../ui/blocks'
import { viewHref } from '../components/shell/nav'
import { USAGE_HREF } from '../settings/usageView'
import { AskMethod } from '../components/ask/AskMethod'
import { FindOrders } from '../components/ask/FindOrders'

const ML_URL = process.env.NEXT_PUBLIC_ML_URL ?? 'http://localhost:8000'

/**
 * "Ask FillScore", the app's Home (IA v4, step 3). Three states:
 *  - demo: a demo account runs no model on request, so the chips play RECORDED answers of the real agent, verbatim, labelled
 *    "Recorded answer, not live"; there is no input box;
 *  - live: a signed-in account with measured orders asks the existing agent (two budget units per question);
 *  - blocked: a signed-in account without measured orders: Ask is disabled and says why.
 * Every figure in an answer is placed by code. The language-model heading shows only over text the model wrote.
 */
export const LIVE_CHIPS = [
  'What did my orders cost in total?',
  'Which orders cost the most?',
  'What score did my execution get?',
  'How did my market orders compare with the modelled cost?',
] as const

/** One sentence for all three tabs; the method and find tabs say what is theirs in their own first line. */
export const ASK_INTRO = 'Answers come only from what FillScore has stored; every figure is placed by code.'
export const LLM_HEADING = 'Explanation (language model; every number was checked against the audit)'

interface SlipData {
  question: string
  view: AskView
  /** The line that says who answered and when (recorded answers only). */
  credit: string | null
  recorded: boolean
  label: string | null
}

/** Opens an order's receipt over the page (the page owns the sheet). Null where the card stands alone: then no answer offers one. */
type OpenOrder = (orderId: string, symbol?: string) => void
const OpenOrderContext = createContext<OpenOrder | null>(null)

/** The printed slip: the paper feeds out of the slot and its lines print in order (appshell.css). */
function Slip({ slip, scope }: { slip: SlipData; scope: string }) {
  const { view } = slip
  const openOrder = useContext(OpenOrderContext)
  const lines: Array<{ key: string; node: ReactNode; className?: string }> = [
    { key: 'h', node: 'ANSWER', className: 'text-center font-mono tracking-[0.08em]' },
    ...(slip.recorded ? [{ key: 'r', node: 'RECORDED ANSWER, NOT LIVE', className: 'text-center font-mono text-[12px] tracking-[0.06em] text-ui-graphite' }] : []),
    // the account's period and order count, placed by code, so a slip read alone keeps its scope
    ...(scope ? [{ key: 'c', node: scope, className: 'text-center font-mono text-[12px] tracking-[0.06em] text-ui-graphite uppercase' }] : []),
    { key: 'q', node: <><span className="font-mono text-[12px] tracking-[0.06em] text-ui-graphite">QUESTION </span><span className="font-sans text-[15px]">{slip.question}</span></>, className: 'mt-3' },
    // the heading only over text the model wrote; a code-built sentence says so in its own line instead
    ...(view.byModel ? [{ key: 'lh', node: LLM_HEADING, className: 'mt-3 font-sans text-[13px] text-ui-graphite' }] : []),
    { key: 'a', node: view.answer, className: cnAnswer(view.byModel) },
    ...(view.note ? [{ key: 'n', node: view.note, className: 'font-sans text-[14px] text-ui-graphite' }] : []),
    ...(view.meta ? [{ key: 'm', node: view.meta, className: 'mt-2 font-sans text-[14px] text-ui-graphite' }] : []),
    ...(slip.credit ? [{ key: 'w', node: slip.credit, className: 'font-sans text-[14px] text-ui-graphite' }] : []),
  ]
  return (
    <div>
      <div className="fa-slot" aria-hidden="true" />
      <div className="fa-slip fs-receipt" data-print="true" data-testid="ask-slip">
        {lines.map((l, i) => (
          <p key={l.key} className={`fa-line ${l.className ?? ''}`} style={{ ['--d' as string]: `${Math.min(i * 18, 360)}ms` }}>{l.node}</p>
        ))}
        {/* the orders the answer names, by the ids code placed in it */}
        {openOrder && view.orderIds.length ? (
          <div className="fa-line mt-3 font-sans text-[14px]" data-testid="ask-receipts" style={{ ['--d' as string]: `${Math.min(lines.length * 18, 360)}ms` }}>
            <p id="ask-receipts-label">{view.orderIds.length === 1 ? 'Open the receipt of this order:' : 'Open the receipt of an order:'}</p>
            <ul aria-labelledby="ask-receipts-label">
              {view.orderIds.map((id) => (
                <li key={id}><button type="button" onClick={() => openOrder(id)} className="min-h-8 max-w-full text-left font-mono text-[13px] font-medium [overflow-wrap:anywhere] underline underline-offset-4 pointer-coarse:min-h-11">{id}</button></li>
              ))}
            </ul>
          </div>
        ) : null}
        {view.values.length ? (
          <div className="fa-line mt-3" style={{ ['--d' as string]: `${Math.min(lines.length * 18, 360)}ms` }}>
            <Fold label={`Values used (${view.values.length})`} testId="ask-values">
              <ul className="mt-1.5 flex flex-col gap-0.5 text-[12px] [overflow-wrap:anywhere]">{view.values.map((v) => <li key={v}>{v}</li>)}</ul>
            </Fold>
          </div>
        ) : null}
        {slip.label ? <p className="mt-3 font-sans text-[13px] text-ui-graphite">{slip.label}</p> : null}
      </div>
    </div>
  )
}
const cnAnswer = (byModel: boolean) => `font-sans text-[18px] leading-snug font-bold tracking-[-0.015em]${byModel ? '' : ' mt-3'}`

function Chips({ items, onPick, picked, disabled, label }: { items: readonly string[]; onPick: (i: number) => void; picked: number | null; disabled?: boolean; label: string }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {items.map((q, i) => (
        <li key={q} className="max-w-full">
          <button type="button" className="fa-chip" data-picked={picked === i} disabled={disabled} onClick={() => onPick(i)} data-testid="ask-chip">{q}</button>
        </li>
      ))}
    </ul>
  )
}

/** The Ask section is a card of the Home page (design v5 step 5): a 16 px title, one sentence, the content. Sections of the page are spaced by the page's own gap.
 *  Two tabs (F01): the account's own executions (the default, unchanged), and "Ask the method" (the documents, and for a signed-in account its notes). */
function Frame({ children, accessToken, demoId, demo = false }: { children: ReactNode; accessToken?: string | null; demoId: string; /** A demo account's trader is synthetic: the card never calls the orders "yours". */ demo?: boolean }) {
  const [tab, setTab] = useState<'own' | 'method' | 'find'>('own')
  const openOrder = useContext(OpenOrderContext)
  const tabClass = (on: boolean) => `min-h-9 rounded-lg px-3 text-[14px] font-medium whitespace-nowrap max-sm:px-2.5 max-sm:text-[13px] pointer-coarse:min-h-11 ${on ? 'bg-ui-raised text-ui-ink shadow-ui' : 'text-ui-graphite hover:text-ui-ink'}`
  return (
    <Card title={demo ? 'Ask about the synthetic trader’s orders' : 'Ask about your past orders'} sentence={ASK_INTRO} id="ask" testid="ask-home">
      <div role="tablist" aria-label="What to ask about" className="flex w-fit max-w-full gap-0.5 rounded-xl bg-ui-overlay p-1">
        <button type="button" role="tab" id="ask-tab-own" aria-selected={tab === 'own'} aria-controls="ask-panel-own" className={tabClass(tab === 'own')} onClick={() => setTab('own')} data-testid="ask-tab-own">{demo ? 'This account' : 'Your executions'}</button>
        <button type="button" role="tab" id="ask-tab-method" aria-selected={tab === 'method'} aria-controls="ask-panel-method" className={tabClass(tab === 'method')} onClick={() => setTab('method')} data-testid="ask-tab-method">Ask the method</button>
        <button type="button" role="tab" id="ask-tab-find" aria-selected={tab === 'find'} aria-controls="ask-panel-find" className={tabClass(tab === 'find')} onClick={() => setTab('find')} data-testid="ask-tab-find">Find orders</button>
      </div>
      <div role="tabpanel" id="ask-panel-own" aria-labelledby="ask-tab-own" hidden={tab !== 'own'} className="flex flex-col gap-4">{children}</div>
      <div role="tabpanel" id="ask-panel-method" aria-labelledby="ask-tab-method" hidden={tab !== 'method'}>
        {tab === 'method' ? <AskMethod mlBaseUrl={ML_URL} accessToken={accessToken} demoId={demoId} testId="ask-method-home" /> : null}
      </div>
      <div role="tabpanel" id="ask-panel-find" aria-labelledby="ask-tab-find" hidden={tab !== 'find'}>
        {tab === 'find' ? <FindOrders mlBaseUrl={ML_URL} accessToken={accessToken} demoId={demoId} testId="find-orders-home" onOpenOrder={openOrder ?? undefined} /> : null}
      </div>
    </Card>
  )
}

/** A demo account: recorded questions only. */
function RecordedAsk({ demoId, signedIn, scope }: { demoId: string; signedIn: boolean; scope: string }) {
  const [doc, setDoc] = useState<RecordedDoc | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    // the recorded answers are their own chunk: only a demo page fetches them
    // 2026-11-23 (ADR-0018): the answers recorded with the typed-claims path under claim rules 1.1.0 (the review's fixes). The earlier
    // recordings (ask-recorded.json, the free-text path; ask-recorded-claims.json, rules 1.0.0) stay beside it, unchanged
    void import('../lib/ask/ask-recorded-claims-1.1.0.json').then((m) => { if (live) setDoc(m.default as unknown as RecordedDoc) }).catch(() => undefined)
    return () => { live = false }
  }, [])
  const answers: RecordedAnswer[] = doc && doc.account === demoId ? recordedAnswers(doc) : []
  const a = picked === null ? null : answers[picked]
  return (
    <Frame demoId={demoId} demo>
      <p className="text-[14px] text-ui-ink">
        {answers.length ? 'Select a recorded question to print its answer. ' : doc ? 'No recorded questions for this demo trader. ' : ''}
        <span className="text-ui-graphite">
          {doc && !answers.length ? (
            <>Recorded answers exist for <Link href={viewHref('home', 'demo-moderate', signedIn)} className="text-ui-ink underline underline-offset-2">the mixed-orders trader</Link>. </>
          ) : ''}
          Demo accounts run no model on request;{' '}
          {signedIn
            ? <Link href="/app" className="text-ui-ink underline underline-offset-2">open your own account</Link>
            : <><Link href="/signup" className="text-ui-ink underline underline-offset-2">sign up</Link> or <Link href="/login" className="text-ui-ink underline underline-offset-2">log in</Link></>} to ask about your own executions.
        </span>
      </p>
      {/* screen readers hear the answer sentence once, not every printed line */}
      <p className="sr-only" role="status">{a?.view.answer ? `Recorded answer: ${a.view.answer}${a.view.note ? ` ${a.view.note}` : ''}` : ''}</p>
      {!doc ? <div className="flex flex-wrap gap-2">{['w-52', 'w-60', 'w-96', 'w-56'].map((w) => <Skeleton key={w} className={`h-11 max-w-full ${w}`} />)}</div> : null}
      {/* wide screens: the questions on the left, the answer's place beside them, so an answer prints in view and nothing jumps */}
      {answers.length ? (
        <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-2">
          <Chips items={answers.map((x) => x.question)} onPick={setPicked} picked={picked} label="Recorded questions" />
          <div className="min-w-0">
            {a && doc ? <Slip key={picked} scope={scope} slip={{ question: a.question, view: a.view, credit: a.credit, recorded: true, label: doc.label }} />
              : <p className="grid min-h-44 place-items-center rounded-xl border border-dashed border-ui-rule px-4 text-center text-[14px] text-ui-graphite max-lg:hidden">Select a question to read its recorded answer here.</p>}
          </div>
        </div>
      ) : null}
    </Frame>
  )
}

/** A signed-in account with measured orders: the live agent. */
function LiveAsk({ mlBaseUrl, accessToken, scope }: { mlBaseUrl: string; accessToken: string | null | undefined; scope: string }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState<string | null>(null)
  const [view, setView] = useState<AskView | null>(null)
  const [n, setN] = useState(0)

  const send = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    setBusy(true); setView(null); setAsked(q)
    try {
      const res = await fetch(`${mlBaseUrl}/ml/agents/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify({ question: q }),
      })
      setView(describeAsk(res.status, await res.json().catch(() => null)))
    } catch {
      setView(describeAsk(0, null))
    } finally {
      setBusy(false); setN((x) => x + 1)
    }
  }
  return (
    <Frame demoId="demo-moderate" accessToken={accessToken}>
      <div className="flex max-w-[760px] flex-wrap items-end gap-3" data-testid="ask-panel">
        <Field label="Ask about your past executions" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300}
          placeholder="For example: which orders cost the most?" onKeyDown={(e) => { if (e.key === 'Enter') void send(question) }} disabled={busy} className="min-w-64 flex-1" />
        <Button onClick={() => void send(question)} disabled={!question.trim()} loading={busy}>{busy ? 'Asking…' : 'Ask'}</Button>
      </div>
      <Chips items={LIVE_CHIPS} picked={null} disabled={busy} label="Suggested questions" onPick={(i) => { setQuestion(LIVE_CHIPS[i]); void send(LIVE_CHIPS[i]) }} />
      <p className="sr-only" role="status">{view?.answer ? `${view.answer}${view.note ? ` ${view.note}` : ''}` : ''}</p>
      {view?.error ? (
        <div data-testid="ask-error" className="flex max-w-[640px] flex-col gap-1">
          <Banner kind="refused" title={view.error} />
          {view.usageLink ? <Link href={USAGE_HREF} data-testid="ask-usage-link" className="inline-flex items-center text-[14px] text-ui-ink underline underline-offset-4 pointer-coarse:min-h-11">See what was used</Link> : null}
        </div>
      ) : null}
      <div className="max-w-[640px]" data-testid="ask-answer">
        {view?.answer && asked ? <Slip key={n} scope={scope} slip={{ question: asked, view, credit: null, recorded: false, label: null }} /> : null}
      </div>
    </Frame>
  )
}

/** A signed-in account without measured orders. */
function BlockedAsk({ accessToken }: { accessToken?: string | null }) {
  return (
    <Frame demoId="demo-moderate" accessToken={accessToken}>
      <div className="flex max-w-[760px] flex-wrap items-end gap-3" data-testid="ask-panel">
        <Field label="Ask about your past executions" disabled placeholder="Ask needs measured orders." className="min-w-64 flex-1" />
        <Button disabled>Ask</Button>
      </div>
      <p className="text-[15px] text-ui-graphite" data-testid="ask-disabled">Ask needs measured orders.</p>
    </Frame>
  )
}

export type AskHomeProps = { onOpenOrder?: OpenOrder } & (
  | { mode: 'demo'; demoId: string; signedIn: boolean; scope: string }
  | { mode: 'live'; mlBaseUrl: string; accessToken: string | null | undefined; scope: string }
  | { mode: 'blocked'; accessToken?: string | null })

export function AskHome(p: AskHomeProps) {
  return <OpenOrderContext.Provider value={p.onOpenOrder ?? null}><AskCard {...p} /></OpenOrderContext.Provider>
}

function AskCard(p: AskHomeProps) {
  if (p.mode === 'demo') return <RecordedAsk demoId={p.demoId} signedIn={p.signedIn} scope={p.scope} />
  if (p.mode === 'live') return <LiveAsk mlBaseUrl={p.mlBaseUrl} accessToken={p.accessToken} scope={p.scope} />
  return <BlockedAsk accessToken={p.accessToken} />
}
