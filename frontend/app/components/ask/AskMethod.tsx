'use client'

import { useState } from 'react'
import { Banner } from '../../ui/Banner'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { WakingNote } from './WakingNote'
import { describeRag, passageOf, RAG_COPY, type RagView } from '../../lib/rag/ragView'

export const METHOD_CHIPS = [
  'How is the effective half-spread computed?',
  'What did version 2.3.0 change?',
  'How are fees scored?',
] as const

/**
 * "Ask the method and my receipts" (F01). The answer is sentences of FillScore's own documents (or code-built sentences about the account's
 * costliest orders), each with a numbered citation that opens its source passage. A visitor and a demo account read the public documents only
 * (`demoId`, no token); a signed-in account sends its token and also gets its notes searched ("Your notes that match", never sent to a model).
 */
export function AskMethod({ mlBaseUrl, accessToken, demoId, testId = 'ask-method' }: { mlBaseUrl: string; accessToken?: string | null; demoId: string; testId?: string }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState<string | null>(null)
  const [view, setView] = useState<RagView | null>(null)
  const [open, setOpen] = useState<{ chunkId: string; sentenceId: string } | null>(null)

  const send = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    setBusy(true); setView(null); setOpen(null); setAsked(q)
    try {
      const res = await fetch(`${mlBaseUrl}/ml/rag/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify(accessToken ? { question: q } : { question: q, userId: demoId }),
      })
      setView(describeRag(res.status, await res.json().catch(() => null)))
    } catch {
      setView(describeRag(0, null))
    } finally {
      setBusy(false)
    }
  }

  const passage = view && open ? passageOf(view, open.chunkId, open.sentenceId) : null
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <p className="text-[15px] text-ui-graphite">{RAG_COPY.hint}</p>
      <div className="flex max-w-[760px] flex-wrap items-end gap-3">
        <Field label="Ask about the method" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} placeholder={RAG_COPY.placeholder}
          onKeyDown={(e) => { if (e.key === 'Enter') void send(question) }} disabled={busy} className="min-w-64 flex-1" />
        <Button onClick={() => void send(question)} disabled={!question.trim()} loading={busy} data-testid="rag-ask">{busy ? 'Asking…' : RAG_COPY.button}</Button>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
        {METHOD_CHIPS.map((q) => (
          <li key={q} className="max-w-full">
            <button type="button" className="min-h-11 max-w-full rounded-[10px] border border-ui-rule bg-ui-raised px-3.5 py-2 text-left text-[14px] font-medium text-ui-ink shadow-ui hover:bg-ui-overlay disabled:opacity-60" disabled={busy} onClick={() => { setQuestion(q); void send(q) }} data-testid="rag-chip">{q}</button>
          </li>
        ))}
      </ul>

      <WakingNote busy={busy} />
      {view?.error ? <div data-testid="rag-error" className="max-w-[640px]"><Banner kind="refused" title={view.error} /></div> : null}
      {view?.state === 'refused' ? <div data-testid="rag-refused" className="max-w-[640px]"><Banner kind="info" title={view.headline ?? ''} /></div> : null}
      {view?.state === 'no-answer' ? <p className="max-w-[640px] text-[15px] text-ui-ink" data-testid="rag-no-answer">{view.headline}</p> : null}

      {view?.state === 'answer' ? (
        <section className="flex max-w-[68ch] flex-col gap-2" aria-label={`Answer to: ${asked ?? ''}`} data-testid="rag-answer">
          {view.degradedNote ? <p className="text-[14px] text-ui-graphite" data-testid="rag-degraded">{view.degradedNote}</p> : null}
          <ol className="flex flex-col gap-2">
            {view.sentences.map((s) => {
              const isOpen = open?.chunkId === s.chunkId && open.sentenceId === s.sentenceId
              return (
                <li key={`${s.chunkId}#${s.sentenceId}`} className="text-[16px] leading-[1.6] text-ui-ink" data-testid="rag-sentence">
                  {s.text}
                  <button type="button" data-testid="rag-cite" aria-expanded={isOpen} aria-label={`Open the source of sentence ${s.n}: ${s.where}`}
                    onClick={() => setOpen(isOpen ? null : { chunkId: s.chunkId, sentenceId: s.sentenceId })}
                    className="ml-1 inline-flex min-w-6 items-center justify-center rounded-[4px] border border-dashed border-ui-edge px-1 font-mono text-[12px] text-ui-ink underline-offset-2 align-middle hover:underline pointer-coarse:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
                    {s.n}
                  </button>
                </li>
              )
            })}
          </ol>
          {passage ? (
            <div role="region" aria-label="Source passage" data-testid="rag-passage" className="bg-ui-raised p-3 shadow-ui">
              <p className="font-mono text-[12px] text-ui-graphite [overflow-wrap:anywhere]">{passage.path} · {passage.title}</p>
              <ul className="mt-2 flex flex-col gap-1 text-[14px] leading-5 text-ui-ink">
                {passage.sentences.map((p, i) => <li key={i}>{p.cited ? <mark className="bg-[color-mix(in_srgb,var(--ui-focus)_25%,transparent)] text-ui-ink">{p.text}</mark> : p.text}</li>)}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {view?.notes.length ? (
        <section className="max-w-[68ch]" aria-label={RAG_COPY.notesTitle} data-testid="rag-notes">
          <h3 className="text-[15px] font-bold text-ui-ink">{RAG_COPY.notesTitle}</h3>
          <p className="text-[13px] text-ui-graphite">{RAG_COPY.notesHint}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {view.notes.map((n) => (
              <li key={n.id} className="text-[15px] text-ui-ink">
                <span className="mr-2 border border-dashed border-ui-edge px-1.5 py-0.5 font-mono text-[12px]">{n.label}</span>
                {n.note}
                <span className="ml-2 text-[13px] text-ui-graphite">{[n.symbol, n.when].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view && view.provenance ? <p className="text-[13px] text-ui-graphite" data-testid="rag-provenance">{view.provenance}</p> : null}
      <p className="sr-only" role="status">{view?.state === 'answer' ? view.sentences.map((s) => s.text).join(' ') : view?.headline ?? view?.error ?? ''}</p>
    </div>
  )
}
