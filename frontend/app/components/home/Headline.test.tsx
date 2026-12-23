import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { InspectorManifest } from '../../ui/v8/inspector/inspectorModel'
import * as mod from './Headline'
import { Headline, SUBLINE } from './Headline'

const manifest = JSON.parse(readFileSync(join(__dirname, '../../../public/trade/manifest.json'), 'utf8')) as InspectorManifest
const SPARK = { w: 120, h: 40, points: [[0, 20], [60, 5], [120, 30]] as Array<[number, number]>, marker: [60, 5] as [number, number] }
const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
const html = () => renderToStaticMarkup(<h1><Headline m={manifest} spark={SPARK} /></h1>)

describe('hero headline (v8.1: variant a only; b and c stay in docs/design/v8/REVIEW.md as history)', () => {
  it('the module offers one headline, not variants', () => {
    expect(Object.keys(mod).sort()).toEqual(['Headline', 'SUBLINE'])
  })
  it('reads "Every fill has a cost +0.76 bps your exchange never showed." (the chip figure is the manifest string)', () => {
    expect(text(html())).toBe('Every fill has a cost +0.76 bps your exchange never showed.')
  })
  it('sets two lines: the first ends with the chip, the second is "your exchange never showed."', () => {
    const h = html()
    const lines = [...h.matchAll(/<span class="v8-hl-line">([\s\S]*?)<\/span>(?=\s*<span class="v8-hl-line">|<\/h1>)/g)]
    expect(lines).toHaveLength(2)
    expect(text(lines[0][1])).toBe('Every fill has a cost +0.76 bps')
    expect(text(h.slice(h.lastIndexOf('v8-hl-line')))).toContain('your exchange never showed.')
  })
  it('"cost" and the chip sit in one no-break element, so the chip cannot wrap away from the word', () => {
    const h = html()
    const glue = /<span class="v8-hl-glue">cost[\s\S]*?role="img"[\s\S]*?<\/span><\/span><\/span><\/span>/.exec(h)
    expect(glue).not.toBeNull()
  })
  it('the chip is one object with two parts, tape then figure, and one accessible name', () => {
    const h = html()
    expect(h.match(/role="img"/g)).toHaveLength(1)
    expect(h).toContain('aria-label="effective cost of the demo fill, +0.76 bps"')
    expect(h).toContain('<svg')
    expect(h).toContain('class="v8-chip-sep"')
    expect(h.indexOf('<svg')).toBeLessThan(h.indexOf('v8-chip-sep'))
    expect(h.indexOf('v8-chip-sep')).toBeLessThan(h.indexOf('+0.76 bps</span>'))
  })
  it('the source file holds no digit outside comments, so every number in a chip is served, not written', () => {
    const src = readFileSync(join(__dirname, 'Headline.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    // the sparkline's own drawing constants (viewBox, radius, toFixed) are layout and are the only digits allowed
    const noLayout = src.replace(/toFixed\(\d\)/g, '').replace(/r="[\d.]+"/g, '').replace(/'0\.62em'|'1\.6em'|'1\.2em'|'0\.5em'/g, '').replace(/i === 0/g, '').replace(/\$\{s\.w\}|\$\{s\.h\}/g, '').replace(/0 0 /g, '').replace(/v8/g, 'v').replace(/\[[01]\]/g, '')
    expect(noLayout).not.toMatch(/\d/)
  })
  it('the subline is one sentence, past tense of what it does, no advice', () => {
    expect(SUBLINE).toBe('FillScore measures what each past fill cost against the public prints of the same second.')
    expect(SUBLINE.split('.').filter(Boolean).length).toBe(1)
  })
})
