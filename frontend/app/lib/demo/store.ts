import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { serverApiBase } from '../serverApiBase'
import { isDemoId, resolveDemo, type DemoAnswer, type DemoId, type PeriodAnswers, type WholeAnswers } from './resolve'

/**
 * The stored demo answers on the server: files of this deployment, read once per server process. No network and no database.
 *
 * Off under the e2e flag: those browser tests reshape the demo data in their own database and must see what the API answers.
 */
export const storedAnswersOn = (vars: Record<string, string | undefined> = process.env) => !vars.FILLSCORE_E2E

// Each address is written out whole, so the build can see which files the server needs and takes only those.
const WHOLE: Record<DemoId, () => Buffer> = {
  'demo-disciplined': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-disciplined.whole.json.br')),
  'demo-moderate': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-moderate.whole.json.br')),
  'demo-aggressive': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-aggressive.whole.json.br')),
}
const PERIODS: Record<DemoId, () => Buffer> = {
  'demo-disciplined': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-disciplined.periods.json.br')),
  'demo-moderate': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-moderate.periods.json.br')),
  'demo-aggressive': () => readFileSync(join(process.cwd(), 'app/lib/demo/answers/demo-aggressive.periods.json.br')),
}
const unpack = <T>(b: Buffer) => JSON.parse(brotliDecompressSync(b).toString('utf8')) as T
const once = <T>(files: Record<DemoId, () => Buffer>) => {
  const kept = new Map<DemoId, T>()
  return (id: DemoId): T => {
    if (!kept.has(id)) kept.set(id, unpack<T>(files[id]()))
    return kept.get(id)!
  }
}
const wholeOf = once<WholeAnswers>(WHOLE)
const periodsOf = once<PeriodAnswers>(PERIODS)

/** The stored answer to a GET address under /api (`/audit/score?userId=demo-moderate`), or null when it is not stored. */
export function demoAnswer(address: string): DemoAnswer | null {
  const { pathname, searchParams } = new URL(address, 'http://demo.invalid')
  const id = searchParams.get('userId') ?? /^\/audit\/share\/([^/]+)$/.exec(pathname)?.[1]
  return isDemoId(id) ? resolveDemo(wholeOf(id), () => periodsOf(id), pathname, searchParams) : null
}

/** A stored answer's JSON body; null when it is not stored or the stored answers are off. */
export function demoBody(address: string): unknown {
  const a = storedAnswersOn() ? demoAnswer(address) : null
  return a?.kind === 'json' ? a.body : null
}

/** `fetch` for the server's own reads: a demo answer comes from the store, anything else from the API. */
export async function siteFetch(url: string, init?: RequestInit): Promise<Response> {
  const base = serverApiBase()
  const body = url.startsWith(`${base}/`) ? demoBody(url.slice(base.length)) : null
  return body === null ? fetch(url, init) : Response.json(body)
}
