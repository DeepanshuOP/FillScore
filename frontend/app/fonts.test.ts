import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Every font file `next/font` declares is preloaded by the pages unless it says otherwise, so the list is kept short. Design v9 (2026-12-23):
// production declares three faces, Geist Sans, Cal Sans and Geist Mono. Cabinet Grotesk and Departure Mono (v3 to v5) left production;
// the design v3 lab still draws them through plain `@font-face` rules in its own stylesheet, so no production page loads them.
const src = readFileSync(join(__dirname, 'fonts.ts'), 'utf8')
const v8 = readFileSync(join(__dirname, 'ui', 'v8', 'fonts.ts'), 'utf8')

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? (f === 'design-lab' || f === 'node_modules' ? [] : cssFiles(p)) : f.endsWith('.css') ? [p] : []
  })
}

describe('fonts', () => {
  it('production declares three faces and none of the faces it replaced', () => {
    expect(src).toContain('${geist.variable} ${calSans.variable} ${geistMono.variable}')
    expect(src + v8).not.toMatch(/cabinet-grotesk-\d+\.woff2|departure-mono\.woff2/)
    expect([...(src + v8).matchAll(/= localFont\(/g)]).toHaveLength(3)
  })
  it('each file is a Latin subset (Geist under 45 kB, Cal Sans under 35 kB, Geist Mono under 25 kB) and the licence texts stay beside them', () => {
    expect(statSync(join(__dirname, 'fonts/geist-sans-latin.woff2')).size).toBeLessThan(45_000)
    expect(statSync(join(__dirname, 'fonts/calsans-display-latin.woff2')).size).toBeLessThan(35_000)
    expect(statSync(join(__dirname, 'fonts/geist-mono-latin.woff2')).size).toBeLessThan(25_000)
    for (const f of ['GEIST-OFL.txt', 'CALSANS-OFL.txt']) expect(statSync(join(__dirname, 'fonts', f)).size).toBeGreaterThan(1000)
  })
  it('a rule that sets the display family sets a weight Cal Sans has (500 to 700) in the same rule', () => {
    let seen = 0
    for (const f of cssFiles(join(__dirname))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/\{[^{}]*font-family:\s*var\(--(?:ui-display|v8-font-display)\)[^{}]*\}/g)) {
        const w = /font-weight:\s*(\d+)/.exec(m[0])?.[1]
        expect(w, `${f}: ${m[0].slice(0, 80)}`).toBeDefined()
        seen++
        expect(Number(w)).toBeGreaterThanOrEqual(500)
        expect(Number(w), `${f}: ${m[0].slice(0, 80)}`).toBeLessThanOrEqual(700)
      }
    }
    expect(seen).toBeGreaterThan(8)
  })
})
