import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chartSourceLine } from './printsTape'

// Design v5 order, step 1: every source line under a card or chart names the data ("Your orders, measured against Binance public
// trades."), never an API path. This scans the text that follows each `source=` prop in the app's pages and the chart source line.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? (f === 'design-lab' || f === 'node_modules' ? [] : files(p)) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [p] : []
  })
}
const PATH_WORDS = /\/(audit|api|ml|auth)\/|\bGET \/|orders-summary|orders-ledger/

describe('source lines', () => {
  const root = join(__dirname, '..')
  it('no source prop in the app mentions an API path', () => {
    let seen = 0
    for (const f of files(root)) {
      const text = readFileSync(f, 'utf8')
      for (const m of text.matchAll(/\bsource=/g)) {
        seen++
        const tail = text.slice(m.index!, m.index! + 400).split(/\n\s*(?:testid|id|className)=/)[0]
        expect(tail, f).not.toMatch(PATH_WORDS)
      }
    }
    expect(seen).toBeGreaterThan(5)
  })
  it('the receipt chart source line names the data and the file, not a path', () => {
    const line = chartSourceLine({ symbol: 'BTCUSDT', arrivalMs: 1, fromMs: 0, toMs: 2, total: 3, truncated: false, prints: [[1, 1, 1, 1, 0]] as never, files: [{ symbol: 'BTCUSDT', date: '2024-01-29', sha256: 'abc' }] })
    expect(line).toBe('Source: Binance public trades, 2024-01-29; SHA-256 in Notes.')
    expect(line).not.toMatch(PATH_WORDS)
  })
})
