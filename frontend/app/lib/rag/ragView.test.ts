import { describe, expect, it } from 'vitest'
import { describeRag, passageOf, RAG_COPY, type RagApi } from './ragView'

const base: RagApi = {
  answered: true, refused: false, degraded: false, fallback: null, answer: 'S0. S1.', n_calls: 1, scope: 'public', provenance: 'synthetic-demo', notes: [],
  sentences: [
    { text: 'S0.', citation: { chunkId: 'm:a', sentenceId: 's0', role: 'FORMULA', kind: 'document', title: 'A', path: 'docs/a.md', label: 'method' } },
    { text: 'S1.', citation: { chunkId: 'm:a', sentenceId: 's1', role: 'DEFINITION', kind: 'document', title: 'A', path: 'docs/a.md', label: 'method' } },
  ],
  passages: { 'm:a': { title: 'A', path: 'docs/a.md', sentences: ['S0.', 'S1.', 'S2.'] } },
}

describe('describeRag', () => {
  it('numbers the shown sentences from 1 and keeps their text word for word', () => {
    const v = describeRag(200, base)
    expect(v.state).toBe('answer')
    expect(v.sentences.map((s) => [s.n, s.text])).toEqual([[1, 'S0.'], [2, 'S1.']])
    expect(v.sentences[0].where).toBe('docs/a.md · A')
  })

  it('opens the whole passage of a citation and marks the cited sentence by its id', () => {
    const v = describeRag(200, base)
    expect(passageOf(v, 'm:a', 's1')).toEqual({ title: 'A', path: 'docs/a.md', sentences: [{ text: 'S0.', cited: false }, { text: 'S1.', cited: true }, { text: 'S2.', cited: false }] })
    expect(passageOf(v, 'no:such', 's0')).toBeNull()
  })

  it('labels a demo answer "synthetic demo" and a signed-in answer by what it read', () => {
    expect(describeRag(200, base).provenance).toBe(RAG_COPY.demo)
    expect(describeRag(200, { ...base, provenance: 'real-user', scope: 'public+account' }).provenance).toBe(RAG_COPY.real)
  })

  it('labels each note "your note" and each order sentence "your orders"', () => {
    const v = describeRag(200, { ...base, provenance: 'real-user', scope: 'public+account',
      notes: [{ tradeId: 't1', symbol: 'BNBUSDT', executedAt: '2024-01-02T10:00:00Z', note: 'late fill', score: 0.3, label: 'your note' }],
      sentences: [{ text: 'Order 1 on SOLUSDT cost 12.5 bps ($1.25).', citation: { chunkId: 'account:costliest', sentenceId: 's0', role: 'FLAGGED_ORDER', kind: 'account', title: 'Your costliest orders', path: 'your measured orders', label: 'your orders' } }],
      passages: { 'account:costliest': { title: 'Your costliest orders', path: 'your measured orders', sentences: ['Order 1 on SOLUSDT cost 12.5 bps ($1.25).'] } } })
    expect(v.notes).toEqual([{ id: 't1', label: 'your note', symbol: 'BNBUSDT', when: '2024-01-02 10:00 UTC', note: 'late fill' }])
    expect(v.sentences[0].source).toBe('your orders')
  })

  it('shows the fixed refusal text and no sentence for a refused question', () => {
    const v = describeRag(200, { ...base, answered: false, refused: true, answer: 'FillScore grades how past orders were executed.', sentences: [], passages: {} })
    expect(v.state).toBe('refused')
    expect(v.headline).toBe('FillScore grades how past orders were executed.')
    expect(v.sentences).toEqual([])
  })

  it('says plainly when nothing answers, and when code built the answer because the model was not used', () => {
    expect(describeRag(200, { ...base, answered: false, sentences: [], answer: 'The documents FillScore holds do not answer this question.' }).state).toBe('no-answer')
    const d = describeRag(200, { ...base, degraded: true, fallback: 'budget_exhausted' })
    expect(d.degradedNote).toBe(RAG_COPY.degraded.budget_exhausted)
    expect(describeRag(200, { ...base, degraded: true, fallback: 'model_unavailable' }).degradedNote).toBe(RAG_COPY.degraded.other)
    expect(describeRag(200, base).degradedNote).toBeNull()
  })

  it('uses fixed words for errors and never the server text', () => {
    expect(describeRag(401, { detail: 'secret server text' }).error).toBe(RAG_COPY.signIn)
    expect(describeRag(500, { detail: { message: 'secret server text' } }).error).toBe(RAG_COPY.failed)
    expect(describeRag(0, null).error).toBe(RAG_COPY.unreachable)
    expect(describeRag(200, null).error).toBe(RAG_COPY.failed)
    for (const s of [401, 403, 429, 500, 0]) expect(JSON.stringify(describeRag(s, { detail: 'secret server text' }))).not.toContain('secret server text')
  })
})
