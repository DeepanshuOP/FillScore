// @vitest-environment node
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RESULTS, RAG, type RagResults } from './data'
import { EvalsView, RagEvals } from './EvalsView'

// F01 B4: the three "Ask the method" result files are on /evals and the page computes none of their figures (same rules as EvalsView.test.tsx).
const NUMBER = /\d+(?:[.:-]\d+)*/g
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ')
const tokensOf = (s: string) => new Set(s.match(NUMBER) ?? [])
const render = (rag: RagResults) => renderToStaticMarkup(createElement(EvalsView, { results: RESULTS, rag }))

function allowed(r: unknown): Set<string> {
  const out = tokensOf(JSON.stringify(r))
  for (const n of JSON.stringify(r).match(/-?\d+(?:\.\d+)?/g) ?? []) { out.add(n); out.add(Number(n).toFixed(1)); out.add(Number(n).toFixed(2)) }
  return out
}

describe('the Ask the method results on /evals', () => {
  it('prints each file with its title, command, source files, date and caveats', () => {
    const t = text(render(RAG))
    for (const r of [RAG.retrieval, RAG.answers, RAG.memory]) {
      expect(t).toContain(r.title)
      expect(t).toContain(r.command)
      for (const s of r.source) expect(t).toContain(s)
      expect(t).toContain(r.date)
      for (const c of r.caveats) expect(t).toContain(c)
    }
  })

  it('prints the original and the held-out questions as two rows, each with its own figures and missed list', () => {
    const c = structuredClone(RAG)
    c.retrieval = { ...c.retrieval, questions: 11, recallAt5: 0.91, mrr: 0.81, missed: ['q77'],
      heldOut: { questions: 7, recallAt1: 0.31, recallAt3: 0.41, recallAt5: 0.51, mrr: 0.61, missed: ['h77'] } }
    const html = render(c)
    const rows = html.match(/<tr>.*?<\/tr>/g)!.map(text)
    const original = rows.find((r) => r.includes('Original'))!
    const held = rows.find((r) => r.includes('Held out'))!
    for (const v of ['11', '0.91', '0.81', 'q77']) expect(original).toContain(v)
    for (const v of ['7', '0.31', '0.41', '0.51', '0.61', 'h77']) expect(held).toContain(v)
    expect(original).not.toContain('h77')
  })

  it('prints the shipped decision, the memory figures and the out-of-scope refusals', () => {
    const t = text(render(RAG))
    expect(t).toContain(String(RAG.memory.withPublicIndex))
    expect(t).toContain('were not shipped')
    expect(t).toContain(String(RAG.answers.outOfScope.refusedByRule))
  })

  it('every number printed is a number of a result file', () => {
    const t = text(render(RAG))
    const ok = allowed(RAG)
    expect([...tokensOf(t)].filter((n) => !allowed(RESULTS).has(n) && !ok.has(n))).toEqual([])
  })

  // Every number of the data gets its own unique value; each printed number must be one of them, and each must be printed.
  it('every number is the value of a field and every numeric field is printed', () => {
    let k = 700000
    const nums: number[] = []
    const strs: string[] = []
    const walk = (v: unknown, key: string): unknown => {
      if (typeof v === 'number') { if (key === 'schema') return v; nums.push(++k); return k }
      if (typeof v === 'string') { strs.push(v); return v }
      if (Array.isArray(v)) return v.map((x) => walk(x, key))
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, walk(x, kk)]))
      return v
    }
    const data = walk(RAG, '') as RagResults
    let t = text(renderToStaticMarkup(createElement(RagEvals, { rag: data })))       // this section alone: the other sections hold their own, unchanged figures
    for (const s of [...new Set(strs)].sort((a, b) => b.length - a.length)) t = t.split(s).join(' ')
    const printed = [...tokensOf(t)]
    const variants = new Map<string, number>()
    for (const n of nums) for (const v of [String(n), n.toFixed(1), n.toFixed(2)]) variants.set(v, n)
    expect(printed.filter((p) => !variants.has(p))).toEqual([])
    const seen = new Set(printed.map((p) => variants.get(p)))
    expect(nums.filter((n) => !seen.has(n))).toEqual([])
  })

  it('a share that was not measured prints as insufficient data, never as zero', () => {
    const c = structuredClone(RAG)
    c.answers.inScope.answerRate = null
    c.answers.judge = null
    expect(text(render(c))).toContain('insufficient data')
  })

  it('the page without the Ask the method results is the page as before', () => {
    expect(text(renderToStaticMarkup(createElement(EvalsView, { results: RESULTS })))).not.toContain(RAG.retrieval.title)
  })
})
