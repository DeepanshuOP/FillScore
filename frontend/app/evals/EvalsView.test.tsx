// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EvalsView } from './EvalsView'
import { RESULTS, type EvalResults } from './data'

// Order of 2026-12-05, D1. /evals renders the committed result files and computes nothing. Three tests hold that:
//  1. the copies in app/evals/results are the files ml-service/evals/results produces (the site is built from frontend/ alone, so they are copied);
//  2. every number in the page text is a number found in a result file (a hand-typed figure fails here);
//  3. changing every count in the data changes the page, and the old counts are gone (the figures come from the data and nothing else).

const root = join(process.cwd(), '..')
const NUMBER = /\d+(?:[.:-]\d+)*/g
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/g, ' ')
const tokensOf = (s: string) => new Set(s.match(NUMBER) ?? [])
// numbers a file holds, as the page may print them: its own tokens, plus a percentage printed with one decimal and a share printed as "n of m"
function allowedTokens(r: EvalResults): Set<string> {
  const out = tokensOf(JSON.stringify(r))
  for (const n of JSON.stringify(r).match(/-?\d+(?:\.\d+)?/g) ?? []) { out.add(n); out.add(Number(n).toFixed(1)); out.add(Number(n).toFixed(2)) }
  return out
}
const render = (r: EvalResults) => renderToStaticMarkup(createElement(EvalsView, { results: r }))

describe('the evals page and its result files', () => {
  it.each(readdirSync(join(root, 'ml-service/evals/results')).filter((f) => f.endsWith('.json') && f !== 'VERSIONS.json'))(
    'app/evals/results/%s is the same text as the file ml-service produces', (f) => {
      expect(readFileSync(join(process.cwd(), 'app/evals/results', f), 'utf8')).toBe(readFileSync(join(root, 'ml-service/evals/results', f), 'utf8'))
    })

  it('every result file is on the page, with its command, its source files and its date', () => {
    const t = text(render(RESULTS))
    for (const r of [RESULTS.invariants, RESULTS.placeholders, RESULTS.ask]) {
      expect(t).toContain(r.title)
      expect(t).toContain(r.command)
      for (const s of r.source) expect(t).toContain(s)
      expect(t).toContain(r.date)
      for (const c of r.caveats) expect(t).toContain(c)
    }
    expect(RESULTS.invariants.rows.length + RESULTS.placeholders.rows.length + RESULTS.ask.rows.length).toBeGreaterThan(0)
  })

  it('every number printed on the page is a number of a result file', () => {
    const t = text(render(RESULTS))
    const allowed = new Set([...allowedTokens(RESULTS)])
    const stray = [...tokensOf(t)].filter((n) => !allowed.has(n))
    expect(stray).toEqual([])
  })

  // Phase D reviewer, 2026-12-05: the union scan above lets a typed "18" pass because 18 is somewhere in the files. This one gives EVERY number of
  // the data its own unique value (700001, 700002, ...), renders, removes every string value of the data (dates, versions, model names, caveats), and
  // requires that each number still printed is one of those values. A typed figure has no sentinel, so it cannot pass; a cell that prints another
  // cell's value or a constant shows up as a sentinel that is missing.
  function sentinelize(r: EvalResults) {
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
    return { data: walk(r, '') as EvalResults, nums, strs }
  }
  it('every number on the page is the value of exactly one field, and every field with a number is printed', () => {
    const { data, nums, strs } = sentinelize(RESULTS)
    let t = text(render(data))
    for (const s of [...new Set(strs)].sort((a, b) => b.length - a.length)) t = t.split(s).join(' ')
    const printed = [...tokensOf(t)]
    const variants = new Map<string, number>()
    for (const n of nums) for (const v of [String(n), n.toFixed(1), n.toFixed(2)]) variants.set(v, n)
    expect(printed.filter((p) => !variants.has(p))).toEqual([])
    const seen = new Set(printed.map((p) => variants.get(p)))
    expect(nums.filter((n) => !seen.has(n))).toEqual([])
  })

  it('no attribute of the view (aria-label, title, alt) carries a number, and the page file types none', () => {
    const html = render(RESULTS)
    const attrs = [...html.matchAll(/\b(?:aria-label|title|alt)="([^"]*)"/g)].map((m) => m[1])
    expect(attrs.filter((a) => /\d/.test(a))).toEqual([])
    const page = readFileSync(join(process.cwd(), 'app/evals/page.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^import .*$/gm, '')
      .replace(/className="[^"]*"/g, '').replace(/id="[^"]*"/g, '').replace(/<\/?h1/g, '<h')       // the tag name h1 is not a figure
    expect(page.match(/\d+/g) ?? []).toEqual([])
  })

  it('the digit scan catches a figure typed into the page', () => {
    // hand value: 4242 is in no result file, so a page that printed it would fail the scan above
    const t = text(render(RESULTS)) + ' 4242 '
    const allowed = allowedTokens(RESULTS)
    expect([...tokensOf(t)].filter((n) => !allowed.has(n))).toEqual(['4242'])
  })

  it('the figures come from the data: every count changed by 7000 shows the new counts and none of the old', () => {
    const bump = (r: EvalResults): EvalResults => {
      const c = structuredClone(r)
      for (const row of c.invariants.rows) { row.runs += 7000; row.gatedViolations += 7000; row.evidenceCitedMisses += 7000; row.flaggedRules120 += 7000; row.flaggedRules130 += 7000 }
      for (const row of c.placeholders.rows) { row.runs += 7000; row.outputs += 7000; row.written += 7000; row.regenerated += 7000; row.fallback += 7000; row.numeralRedactions += 7000; row.claimRedactions += 7000 }
      for (const row of c.ask.rows) { row.questions += 7000; row.written += 7000; row.degraded += 7000; row.schemaInvalid += 7000 }
      return c
    }
    const after = text(render(bump(RESULTS)))
    const first = RESULTS.invariants.rows[0]
    expect(after).toContain(String(first.runs + 7000))
    expect(after).toContain(String(RESULTS.ask.rows[1].written + 7000))
    // the 158 claim-rule redactions of the debate row are in the data; with 7000 added the old figure is no longer printed as a cell
    const debate = RESULTS.placeholders.rows.find((r) => r.role === 'debate')!
    expect(text(render(RESULTS))).toContain(String(debate.claimRedactions))
    expect(after).toContain(String(debate.claimRedactions + 7000))
    expect(after).not.toMatch(new RegExp(`>\\s*${debate.claimRedactions}\\s*<`))
  })

  it('a value that was not measured prints as insufficient data, never as zero', () => {
    const c = structuredClone(RESULTS)
    c.placeholders.rows[0].writtenPct = null
    expect(text(render(c))).toContain('insufficient data')
  })

  it('copy says what was measured and does not advise', () => {
    const t = text(render(RESULTS)).toLowerCase()
    expect(t).toContain('not evidence that one arm is better')
    for (const bad of ['you should', 'we recommend', 'will save', 'could save', 'caused by', 'due to']) expect(t).not.toContain(bad)
  })
})
