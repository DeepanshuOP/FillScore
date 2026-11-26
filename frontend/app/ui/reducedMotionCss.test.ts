import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Design v5 order, step 4 (reduced-motion pass): every receipt/note rule that runs the `fs-fade-in` keyframe is switched off in the
// `prefers-reduced-motion: reduce` block of paper.css (the proposal's "reduced motion: fade 0 ms"). The pass in e2e-shots/reduced5.ts
// found the receipt's overlay still fading under reduce; this keeps a new `fs-fade-in` rule from being added without its reduced twin.
const css = readFileSync(join(__dirname, 'paper.css'), 'utf8')
const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {\n  .fs-stamp'))

describe('paper.css reduced motion', () => {
  it('each selector that animates with fs-fade-in is listed under reduce with animation: none', () => {
    const users = [...css.matchAll(/^\s*([^{}\n@]+?)\s*\{[^}]*animation:\s*fs-fade-in/gm)].map((m) => m[1].trim())
    // floor 5 became 3 on 2026-11-26: the v3 receipt drawer's three fs-fade-in users left with the slot paper (v5 sheet, step 2); the floor only guards that the regex still finds users
    expect(users.length).toBeGreaterThanOrEqual(3)
    for (const sel of users) expect(reduce, sel).toContain(sel)
    expect(reduce).toMatch(/animation: none !important/)
  })

  it('the receipt sheet, which slides with its own keyframes, is also switched off under reduce', () => {
    expect(css).toMatch(/\.fs-sheet\[data-state='open'\]\s*\{[^}]*animation:\s*fs-sheet-in/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.fs-sheet\[data-state\] \{ animation: none !important; \}/)
  })
})
