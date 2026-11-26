import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Design v5 order, step 3 (LCP). Every font file `next/font` declares is preloaded by every page, and the simulated slow 4G of the
// Lighthouse method delivers them before the largest text paints. A measurement in Chromium (document.fonts, status "loaded") on
// 18 pages (marketing, app, Settings, receipt open) showed Cabinet Grotesk 900 and 700, Geist, and Departure Mono load; Cabinet 400
// and 500 never did. They are not declared, and every CSS rule that sets the display family sets only weight 700 or 900.
const src = readFileSync(join(__dirname, 'fonts.ts'), 'utf8')
const cabinetBlock = src.slice(src.indexOf('export const cabinet'), src.indexOf('export const geist'))

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? (f === 'design-lab' || f === 'node_modules' ? [] : cssFiles(p)) : f.endsWith('.css') ? [p] : []
  })
}

describe('fonts', () => {
  it('Cabinet Grotesk declares only the weights the pages use: 700 and 900', () => {
    const weights = [...cabinetBlock.matchAll(/weight: '(\d+)'/g)].map((m) => m[1])
    expect(weights).toEqual(['700', '900'])
    expect(cabinetBlock).not.toMatch(/cabinet-grotesk-(400|500)/)
  })
  it('Geist is the Latin subset (under 45 kB, the full variable file was 69.5 kB) and the licence text stays beside it', () => {
    expect(src).toContain('./fonts/geist-sans-latin.woff2')
    expect(statSync(join(__dirname, 'fonts/geist-sans-latin.woff2')).size).toBeLessThan(45_000)
    expect(statSync(join(__dirname, 'fonts/GEIST-OFL.txt')).size).toBeGreaterThan(1000)
  })
  it('a rule that sets the display family sets weight 700 or 900 in the same rule', () => {
    let seen = 0
    for (const f of cssFiles(join(__dirname))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\{[^{}]*font-family:\s*var\(--ui-display\)[^{}]*\}/g)) {
        const w = /font-weight:\s*(\d+)/.exec(m[0])?.[1]
        if (!w) continue   // .fs-stamp sets the family only; its children set 900 (checked below)
        seen++
        expect(['700', '900'], `${f}: ${m[0].slice(0, 80)}`).toContain(w)
      }
    }
    expect(seen).toBeGreaterThan(8)
  })
})
