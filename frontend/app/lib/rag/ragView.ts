/**
 * View model for "Ask the method and my receipts" (F01). Pure. Every sentence of an answer is a sentence of a FillScore document, or one
 * that code built from the account's measured orders; the server picked them by id and prints them word for word. This file adds only fixed
 * words (labels, errors) and numbers the sentences from 1. The server's own error text is never shown.
 */
export interface RagCitation { chunkId: string; sentenceId: string; role: string; kind: 'document' | 'account'; title: string; path: string; label: string }
export interface RagNote { tradeId: string; symbol?: string | null; executedAt?: string | null; note: string; score: number; label: string }
export interface RagApi {
  answered: boolean; refused: boolean; degraded: boolean; fallback: string | null; answer: string; n_calls: number
  scope: 'public' | 'public+account'; provenance: 'synthetic-demo' | 'real-user'
  sentences: Array<{ text: string; citation: RagCitation }>
  passages: Record<string, { title: string; path: string; sentences: string[] }>
  notes: RagNote[]
}

export const RAG_COPY = {
  title: 'Ask the method',
  hint: 'Answers are sentences of FillScore\'s own documents, each with its source. Nothing is written by a model.',
  placeholder: 'For example: how is the effective half-spread computed?',
  button: 'Ask',
  demo: 'Synthetic demo: this answer reads the public documents only.',
  real: 'This answer reads the public documents and your own account.',
  notesTitle: 'Your notes that match',
  notesHint: 'Found by keyword inside FillScore. Your notes are never sent to a model.',
  signIn: 'Sign in to ask about your own notes and orders.',
  failed: 'The question could not be answered. Please try again.',
  unreachable: 'The service did not answer. It may be starting up; please try again.',
  busy: 'Too many questions right now. Please try again in a few minutes.',
  degraded: {
    budget_exhausted: 'The model allowance is used up, so code picked the best-matching sentences from the documents.',
    other: 'The model was not used for this answer, so code picked the best-matching sentences from the documents.',
  },
  noAnswer: 'The documents FillScore holds do not answer this question.',
} as const

export interface RagView {
  state: 'answer' | 'refused' | 'no-answer' | 'error'
  error: string | null
  headline: string | null
  provenance: string | null
  degradedNote: string | null
  sentences: Array<{ n: number; text: string; where: string; source: string; role: string; chunkId: string; sentenceId: string }>
  passages: RagApi['passages']
  notes: Array<{ id: string; label: string; symbol: string | null; when: string | null; note: string }>
}

const empty: RagView = { state: 'error', error: null, headline: null, provenance: null, degradedNote: null, sentences: [], passages: {}, notes: [] }

const utcMinute = (iso?: string | null): string | null => (iso && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : null)

export function describeRag(status: number, body: unknown): RagView {
  if (status === 0) return { ...empty, error: RAG_COPY.unreachable }
  if (status === 401 || status === 403) return { ...empty, error: RAG_COPY.signIn }
  if (status === 429 || status === 503) return { ...empty, error: RAG_COPY.busy }
  if (status !== 200 || !body || typeof body !== 'object') return { ...empty, error: RAG_COPY.failed }
  const b = body as RagApi
  const provenance = b.provenance === 'synthetic-demo' ? RAG_COPY.demo : RAG_COPY.real
  const notes = (b.notes ?? []).map((n) => ({ id: n.tradeId, label: 'your note', symbol: n.symbol ?? null, when: utcMinute(n.executedAt), note: n.note }))
  const common = { error: null, provenance, passages: b.passages ?? {}, notes, degradedNote: null as string | null }
  if (b.refused) return { ...empty, ...common, state: 'refused', headline: b.answer, passages: {} }
  if (!b.answered || !b.sentences?.length) return { ...empty, ...common, state: 'no-answer', headline: RAG_COPY.noAnswer }
  return {
    ...empty, ...common, state: 'answer', headline: null,
    degradedNote: b.degraded ? (b.fallback === 'budget_exhausted' ? RAG_COPY.degraded.budget_exhausted : RAG_COPY.degraded.other) : null,
    sentences: b.sentences.map((s, i) => ({ n: i + 1, text: s.text, where: `${s.citation.path} · ${s.citation.title}`, source: s.citation.label, role: s.citation.role,
      chunkId: s.citation.chunkId, sentenceId: s.citation.sentenceId })),
  }
}

/** The whole passage a citation points into, with the cited sentence marked (sentence ids are `s<position>`). */
export function passageOf(view: RagView, chunkId: string, sentenceId: string): { title: string; path: string; sentences: Array<{ text: string; cited: boolean }> } | null {
  const p = view.passages[chunkId]
  if (!p) return null
  const at = Number(sentenceId.slice(1))
  return { title: p.title, path: p.path, sentences: p.sentences.map((text, i) => ({ text, cited: i === at })) }
}
