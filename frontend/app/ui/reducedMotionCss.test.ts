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
    expect(users.length).toBeGreaterThanOrEqual(5)
    for (const sel of users) expect(reduce, sel).toContain(sel)
    expect(reduce).toMatch(/animation: none !important/)
  })
})
