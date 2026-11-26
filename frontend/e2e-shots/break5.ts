/**
 * break-ui for design v5 (orders of 2026-11-26, step 4): Home, Costs, Orders, Fills, Check and Settings with the demo's worst cases
 * (long values and ids, no orders, one order; the normal 245) at 390, 320 and 720 px (about 200% zoom of a 1440 px window). Runs
 * look.ts for each combination and prints its DOM checks (horizontal overflow, elements past the viewport, overlapping text, axe).
 * Needs a production server on QA_BASE (default http://localhost:3101).   npx tsx e2e-shots/break5.ts [pageName]
 */
import { execFileSync } from 'node:child_process'

const D = '?userId=demo-moderate'
const PAGES: Array<[string, string, string[]]> = [
  ['home', `/app${D}`, []], ['costs', `/app/costs${D}`, []], ['orders', `/app/orders${D}`, []], ['fills', `/app/fills${D}`, []],
  ['check', '/app/check', []], ['settings', '/app/settings', ['signed']], ['settings-keys', '/app/settings?section=api-keys', ['signed']],
]
const CASES = ['normal', 'long', 'empty', 'one']
const only = process.argv[2]
let bad = 0
for (const [name, path, flags] of PAGES) {
  if (only && only !== name) continue
  for (const c of CASES) {
    if (c !== 'normal' && !/^(home|costs|orders|fills)$/.test(name)) continue   // Check and Settings have no served orders to vary
    const args = ['tsx', 'e2e-shots/look.ts', `b5-${name}-${c}`, path, '390,320,720', ...flags, ...(c === 'normal' ? [] : [`case=${c}`])]
    const out = execFileSync('npx', args, { encoding: 'utf8', timeout: 240000 })
    for (const line of out.split('\n').filter((l) => l.startsWith('{"width"'))) {
      const r = JSON.parse(line) as { width: number; overflow: number; wide: string[]; overlaps: string[]; axe: string[] }
      const problem = r.overflow > 0 || r.wide.length || r.overlaps.length || r.axe.length
      if (problem) bad++
      console.log(`${problem ? 'PROBLEM' : 'ok     '} ${name} ${c} ${r.width}px ${problem ? JSON.stringify({ overflow: r.overflow, wide: r.wide, overlaps: r.overlaps.slice(0, 3), axe: r.axe }) : ''}`)
    }
  }
}
console.log(bad ? `PROBLEMS: ${bad}` : 'ALL OK')
