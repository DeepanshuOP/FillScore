// @vitest-environment jsdom
/**
 * "Ask the method" (F01 B4): a question goes to POST /ml/rag/ask; the answer is the served sentences word for word, each with a numbered
 * citation that opens its source passage; notes are labelled "your note"; a demo answer says "synthetic demo"; a refusal shows the fixed text.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AskMethod } from './AskMethod'
import { RAG_COPY, type RagApi } from '../../lib/rag/ragView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const answer: RagApi = {
  answered: true, refused: false, degraded: false, fallback: null, answer: 'First sentence. Second sentence.', n_calls: 1, scope: 'public', provenance: 'synthetic-demo', notes: [],
  sentences: [
    { text: 'First sentence.', citation: { chunkId: 'm:a', sentenceId: 's0', role: 'DEFINITION', kind: 'document', title: 'Alpha', path: 'docs/a.md', label: 'method' } },
    { text: 'Second sentence.', citation: { chunkId: 'm:a', sentenceId: 's2', role: 'FORMULA', kind: 'document', title: 'Alpha', path: 'docs/a.md', label: 'method' } },
  ],
  passages: { 'm:a': { title: 'Alpha', path: 'docs/a.md', sentences: ['First sentence.', 'Middle sentence.', 'Second sentence.'] } },
}

let root: ReturnType<typeof createRoot> | null = null
let host: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; vi.restoreAllMocks() })

function mount(props: Partial<Parameters<typeof AskMethod>[0]>, reply: { status: number; body: unknown }) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(reply.body), { status: reply.status }))
  vi.stubGlobal('fetch', fetchMock)
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => { root!.render(<AskMethod mlBaseUrl="http://ml.test" demoId="demo-moderate" {...props} />) })
  return fetchMock
}

async function ask(text: string) {
  const input = host!.querySelector('input') as HTMLInputElement
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    set.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { (host!.querySelector('[data-testid="rag-ask"]') as HTMLButtonElement).click() })
  await act(async () => { await Promise.resolve() })
}

describe('AskMethod', () => {
  it('posts the question with the demo id and no token, and prints the sentences word for word with numbered citations', async () => {
    const f = mount({}, { status: 200, body: answer })
    await ask('How is it computed?')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://ml.test/ml/rag/ask')
    expect(JSON.parse(init.body as string)).toEqual({ question: 'How is it computed?', userId: 'demo-moderate' })
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
    const lines = [...host!.querySelectorAll('[data-testid="rag-sentence"]')].map((e) => e.textContent)
    expect(lines).toEqual(['First sentence.1', 'Second sentence.2'])                     // the sentence, then its citation number
    expect(host!.textContent).toContain(RAG_COPY.demo)
  })

  it('opens the source passage of a citation and marks the cited sentence', async () => {
    mount({}, { status: 200, body: answer })
    await ask('q')
    const cites = host!.querySelectorAll<HTMLButtonElement>('[data-testid="rag-cite"]')
    await act(async () => { cites[1].click() })
    const panel = host!.querySelector('[data-testid="rag-passage"]')!
    expect(panel.textContent).toContain('docs/a.md')
    expect(panel.textContent).toContain('Alpha')
    expect(panel.querySelector('mark')?.textContent).toBe('Second sentence.')            // s2 is the cited sentence of three
    expect(panel.querySelectorAll('li').length).toBe(3)
    expect(cites[1].getAttribute('aria-expanded')).toBe('true')
    await act(async () => { cites[1].click() })                                          // a second click closes it
    expect(host!.querySelector('[data-testid="rag-passage"]')).toBeNull()
  })

  it('sends the access token and no demo id for a signed-in account, and labels notes "your note"', async () => {
    const f = mount({ accessToken: 'tok' }, { status: 200, body: { ...answer, provenance: 'real-user', scope: 'public+account',
      notes: [{ tradeId: 't1', symbol: 'BNBUSDT', executedAt: '2024-01-02T10:00:00Z', note: 'late fill on the breakout', score: 0.4, label: 'your note' }] } })
    await ask('q')
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toEqual({ question: 'q' })
    const notes = host!.querySelector('[data-testid="rag-notes"]')!
    expect(notes.textContent).toContain(RAG_COPY.notesTitle)
    expect(notes.textContent).toContain('your note')
    expect(notes.textContent).toContain('late fill on the breakout')
    expect(host!.textContent).toContain(RAG_COPY.real)
    expect(host!.textContent).not.toContain('Synthetic demo')
  })

  it('shows the fixed refusal text for a refused question, with no citation', async () => {
    mount({}, { status: 200, body: { ...answer, answered: false, refused: true, answer: 'FillScore grades how past orders were executed.', sentences: [], passages: {} } })
    await ask('Should I buy?')
    expect(host!.querySelector('[data-testid="rag-refused"]')?.textContent).toContain('FillScore grades how past orders were executed.')
    expect(host!.querySelectorAll('[data-testid="rag-cite"]').length).toBe(0)
  })

  it('shows a fixed message when the service fails, and never the server text', async () => {
    mount({}, { status: 500, body: { detail: { message: 'secret server text' } } })
    await ask('q')
    expect(host!.textContent).toContain(RAG_COPY.failed)
    expect(host!.textContent).not.toContain('secret server text')
  })

  it('says when the model was not used', async () => {
    mount({}, { status: 200, body: { ...answer, degraded: true, fallback: 'budget_exhausted' } })
    await ask('q')
    expect(host!.textContent).toContain(RAG_COPY.degraded.budget_exhausted)
  })
})
