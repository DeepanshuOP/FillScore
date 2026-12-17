/**
 * Order of 2026-12-17, B6: the screens changed by F01 and F03 on the production build, at 1440 and 390, Chromium, light theme.
 *   npx tsx e2e-shots/mock-server.ts 3001   and   PORT=3101 npm run start   (FILLSCORE_E2E=1 as in release7.ts)
 *   npx tsx e2e-shots/b6.ts [out-dir=.work/b6]
 * API answers: mock.ts for the app; the two ml-service routes answer from a RECORDED reply (F01: the live run of 2026-12-17, evals/rag_runs/runs.json, with
 * its passages taken from rag/public_index.json) and from the real executor over the demo files (F03: a plan run offline by
 * ml-service/query_plan; the plan is hand-written, the question-to-plan step is not shown live here).
 */
import { chromium, type Page } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../.work/b6'))
mkdirSync(OUT, { recursive: true })
const ML = resolve(__dirname, '../../ml-service')
const D = 'userId=demo-moderate'

const runs = JSON.parse(readFileSync(resolve(ML, 'evals/rag_runs/runs.json'), 'utf8')) as Array<{ id: string; response: Record<string, unknown> & { sentences: Array<{ citation: { chunkId: string } }> } }>
const index = JSON.parse(readFileSync(resolve(ML, 'rag/public_index.json'), 'utf8')) as { chunks: Array<{ id: string; title: string; path: string; sentences: string[] }> }
const rec = runs.find((r) => r.id === 'q02')!.response
const passages = Object.fromEntries([...new Set(rec.sentences.map((s) => s.citation.chunkId))].map((id) => { const c = index.chunks.find((x) => x.id === id)!; return [id, { title: c.title, path: c.path, sentences: c.sentences }] }))
const ragReply = { ...rec, passages }
const planReply = JSON.parse(execFileSync(resolve(ML, '.venv/bin/python'), [resolve(__dirname, 'b6_plan_fixture.py')], { cwd: ML, encoding: 'utf8' }))

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' }
async function mlRoutes(p: Page) {
  const answer = (reply: unknown) => (r: import('playwright').Route) => r.request().method() === 'OPTIONS'
    ? r.fulfill({ status: 204, headers: cors }) : r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(reply) })
  await p.route('**/ml/rag/ask', answer(ragReply))
  await p.route('**/ml/query/plan', answer(planReply))
}

type Shot = { file: string; path: string; run: (p: Page) => Promise<void> }
const SHOTS: Shot[] = [
  { file: 'methodology-ask', path: '/methodology', run: async (p) => {
    await p.getByTestId('rag-chip').first().click(); await p.getByTestId('rag-answer').waitFor({ timeout: 20000 })
    await p.getByTestId('rag-cite').first().click(); await p.getByTestId('rag-passage').waitFor(); await p.getByTestId('methodology-ask').scrollIntoViewIfNeeded() } },
  { file: 'home-method-tab', path: `/app?${D}`, run: async (p) => {
    await p.getByTestId('ask-tab-method').click(); await p.getByTestId('rag-chip').first().click(); await p.getByTestId('rag-answer').waitFor({ timeout: 20000 })
    await p.getByTestId('rag-cite').nth(1).click(); await p.getByTestId('rag-passage').waitFor(); await p.getByTestId('ask-home').scrollIntoViewIfNeeded() } },
  { file: 'home-find-tab', path: `/app?${D}`, run: async (p) => {
    await p.getByTestId('ask-tab-find').click(); await p.getByTestId('plan-suggestion').first().click(); await p.getByTestId('plan-result').waitFor({ timeout: 20000 }); await p.getByTestId('ask-home').scrollIntoViewIfNeeded() } },
  { file: 'evals-rag', path: '/evals', run: async (p) => { await p.locator('#ev-rag-ret').scrollIntoViewIfNeeded() } },
  { file: 'evals-rag-answers', path: '/evals', run: async (p) => { await p.locator('#ev-rag-ans').scrollIntoViewIfNeeded() } },
]

async function main() {
  const b = await chromium.launch()
  const report: string[] = []
  for (const width of [1440, 390]) for (const s of SHOTS) {
    const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: 'light', hasTouch: width < 600, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.addInitScript(() => localStorage.setItem('fs-theme-v5', 'light'))
    await mock(page, false)
    await mlRoutes(page)
    const name = `${s.file}-${width}`
    try {
      await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
      await s.run(page)
      await page.waitForTimeout(900)
      await page.screenshot({ path: resolve(OUT, `${name}.jpg`), type: 'jpeg', quality: 72 })
      // what to look for besides the picture: sideways overflow, and text under 12 px
      const issues = await page.evaluate(() => {
        const out: string[] = []
        if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`horizontal overflow: ${document.documentElement.scrollWidth} > ${window.innerWidth}`)
        const small = [...document.querySelectorAll('main *, [data-testid="ask-home"] *')].filter((e) => e.children.length === 0 && (e.textContent ?? '').trim() && parseFloat(getComputedStyle(e).fontSize) < 12).length
        if (small) out.push(`${small} text nodes under 12 px`)
        return out
      })
      report.push(`${name}: ${issues.length ? issues.join('; ') : 'ok'}`)
    } catch (e) {
      report.push(`${name}: FAILED ${(e as Error).message.split('\n')[0]}`)
      await page.screenshot({ path: resolve(OUT, `${name}-failed.jpg`), type: 'jpeg', quality: 60 }).catch(() => undefined)
    }
    await ctx.close()
  }
  await b.close()
  console.log(report.join('\n'))
}
void main()
