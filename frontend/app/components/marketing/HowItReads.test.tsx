/**
 * Live-site fixes, step 5 (2026-12-03): step 3 of /how-it-works ("The grade.") printed the placeholder "the demo's letter prints here" in a
 * dashed stamp until the browser had fetched the grade, and for good when the fetch failed. The page now fetches the served demo grade on the
 * server and passes it in, so the first paint carries the real stamp; when there is no letter grade the slot is empty (no stamp, no
 * placeholder words). renderToStaticMarkup runs no effect, so its markup is the first paint, before any browser fetch answers.
 * Hand value: 93.40556873724222 prints as "93.4".
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { HowItReads } from './HowItReads'

const graded = { kind: 'graded' as const, letter: 'A', score: 93.40556873724222, scoringVersion: 'v2.3.0' }

describe('HowItReads step 3, first paint', () => {
  it('with the served grade: the stamp carries the letter and the score to one decimal, and no placeholder', () => {
    const html = renderToStaticMarkup(<HowItReads initialGrade={graded} />)
    expect(html).toContain('aria-label="Graded A, 93.4 of 100, January 2024, scoring v2.3.0"')
    expect(html).not.toMatch(/prints here/i)
    expect(html).not.toContain('fs-word-stamp')
  })

  it('with no grade yet or none served: no stamp and no placeholder words (never a made-up letter)', () => {
    for (const initialGrade of [undefined, null, { kind: 'none' as const, text: 'No measured grade yet.' }]) {
      const html = renderToStaticMarkup(<HowItReads initialGrade={initialGrade} />)
      expect(html).not.toMatch(/prints here/i)
      expect(html).not.toContain('fs-word-stamp')
      expect(html).not.toContain('Graded ')
      expect(html).toContain('The grade.')              // the step itself stays
    }
  })
})

describe('no page source contains the placeholder', () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? (f === 'node_modules' || f === '.next' ? [] : walk(p)) : /\.(tsx?|css|md|json)$/.test(f) ? [p] : []
  })
  it('"letter prints here" is in no file of the app', () => {
    const me = __filename
    const hits = walk(join(__dirname, '..', '..')).filter((p) => p !== me && /letter prints here|letter prints&rsquo;|prints here/i.test(readFileSync(p, 'utf8').replace(/&rsquo;/g, "'")))
    expect(hits).toEqual([])
  })
})
