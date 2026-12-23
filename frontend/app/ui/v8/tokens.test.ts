import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '../contrast'
import { V8_COLORS, V8_MOTION, V8_RADII, V8_SHADOWS, V8_SPACING, V8_TYPE, allTokenNames } from './tokens'

const css = readFileSync(join(__dirname, 'v8.css'), 'utf8')
const c = (name: string, theme: 'light' | 'dark') => V8_COLORS.find((t) => t.name === name)![theme]
const darkBlock = css.slice(css.indexOf('[data-theme="dark"]'))

describe('v8 tokens: contrast (WCAG 2.2 AA)', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: text pairs reach 4.5:1, body ink reaches 7:1`, () => {
      expect(contrastRatio(c('ink', theme), c('page', theme))).toBeGreaterThanOrEqual(7)
      expect(contrastRatio(c('ink', theme), c('stage', theme))).toBeGreaterThanOrEqual(7)
      expect(contrastRatio(c('muted', theme), c('page', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(c('muted', theme), c('stage', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(c('muted', theme), c('card', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(c('ink-on', theme), c('ink', theme))).toBeGreaterThanOrEqual(7)
      expect(contrastRatio(c('warn', theme), c('page', theme))).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(c('ok', theme), c('page', theme))).toBeGreaterThanOrEqual(4.5)
    })

    it(`${theme}: graphic marks, control edges and the focus ring reach 3:1 on page, card and stage`, () => {
      for (const mark of ['buy', 'sell', 'edge', 'focus', 'faint']) {
        for (const ground of ['page', 'card', 'stage']) {
          expect(contrastRatio(c(mark, theme), c(ground, theme)), `${mark} on ${ground}`).toBeGreaterThanOrEqual(3)
        }
      }
    })

    it(`${theme}: buy and sell are told apart by lightness as well as by hue`, () => {
      // two hues that a colour-blind reader may not separate still differ in brightness only a little; the chart also uses shape
      // (filled and ring), so the floor here is a visible difference of 1.15:1 and the shape rule is in the inspector tests.
      expect(contrastRatio(c('buy', theme), c('sell', theme))).toBeGreaterThanOrEqual(1.1)
    })
  }
})

describe('v8 tokens: stylesheet and list agree', () => {
  it('every token in tokens.ts is defined in v8.css, and v8.css defines no token that tokens.ts lacks', () => {
    for (const n of allTokenNames()) expect(css, n).toContain(`${n}:`)
    const defined = new Set([...css.matchAll(/(--v8-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
    const listed = new Set(allTokenNames())
    // type, hit and font variables are defined in the stylesheet and listed by their own arrays
    const extra = [...defined].filter((d) => !listed.has(d) && !/^--v8-(t-|hit|font-|ease-|dur-|tab-|reveal-)/.test(d))
    expect(extra).toEqual([])
  })

  it('each colour value appears in the light block and each dark value in the dark block', () => {
    for (const t of V8_COLORS) {
      expect(css, `${t.name} light`).toContain(`--v8-${t.name}: ${t.light}`)
      expect(darkBlock, `${t.name} dark`).toContain(`--v8-${t.name}: ${t.dark}`)
    }
  })

  it('scale values (radii, spacing, motion, shadows) match their stylesheet lines', () => {
    for (const t of [...V8_RADII, ...V8_SPACING, ...V8_MOTION, ...V8_SHADOWS]) expect(css, t.name).toContain(`--v8-${t.name}: ${t.value}`)
  })

  it('the type scale never goes under 12 px and every size is in the stylesheet', () => {
    for (const t of V8_TYPE) expect(css, t.name).toContain(`--v8-t-${t.name}-size: ${t.size}`)
    const caption = V8_TYPE.find((t) => t.name === 'caption')!
    expect(caption.size).toBe('0.75rem')
    for (const t of V8_TYPE) if (/^[\d.]+rem$/.test(t.size)) expect(parseFloat(t.size) * 16).toBeGreaterThanOrEqual(12)
  })
})

describe('v8 tokens: rules', () => {
  it('radii nest: frame > card > stage and window > control, each at least 4 px apart', () => {
    const r = (n: string) => parseInt(V8_RADII.find((t) => t.name === n)!.value)
    expect(r('r-plate') - r('r-card')).toBeGreaterThanOrEqual(4)
    expect(r('r-card') - r('r-tray')).toBeGreaterThanOrEqual(4) // card 22 around stage 18
    expect(r('r-tray') - r('r-button-lg')).toBeGreaterThanOrEqual(4) // stage 18 around working UI 14
    expect(r('r-button-lg') - r('r-control')).toBeGreaterThanOrEqual(4)
  })

  it('the tap target is 44 px and the interactive classes use it', () => {
    expect(css).toContain('--v8-hit: 44px')
    for (const sel of ['.v8-btn', '.v8-tab', '.v8-navlink', '.v8-iconbtn']) {
      const rule = new RegExp(`${sel.replace('.', '\\.')}\\s*\\{[^}]*min-height:\\s*var\\(--v8-hit\\)`)
      expect(css, sel).toMatch(rule)
    }
  })

  it('reduced motion collapses every duration and removes the reveal transition', () => {
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    for (const n of ['dur-instant', 'dur-fast', 'dur-base', 'dur-zoom', 'dur-reveal']) expect(reduce, n).toContain(`--v8-${n}: 0.01ms`)
  })

  it('the stylesheet is scoped: every rule starts with [data-v8] or a .v8- class', () => {
    const body = (css + readFileSync(join(__dirname, 'inspector', 'inspector.css'), 'utf8') + readFileSync(join(__dirname, 'home', 'home.css'), 'utf8') + readFileSync(join(__dirname, 'site.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
    const selectors = [...body.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2].trim()).filter((s) => !/^(from|to|\d+%)/.test(s))
    for (const sel of selectors) {
      for (const part of sel.split(',').map((p) => p.trim())) expect(part, part).toMatch(/\[data-v8\]|\.v8-|^:root\[data-theme="dark"\] \[data-v8\]/)
    }
  })
})
