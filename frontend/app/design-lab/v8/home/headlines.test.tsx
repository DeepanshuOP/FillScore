import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { InspectorManifest } from '../../../ui/v8/inspector/inspectorModel'
import { SUBLINE, headlines } from './headlines'

const manifest = JSON.parse(readFileSync(join(__dirname, '../../v7/tiles/manifest.json'), 'utf8')) as InspectorManifest
const SPARK = { w: 120, h: 40, points: [[0, 20], [60, 5], [120, 30]] as Array<[number, number]>, marker: [60, 5] as [number, number] }
const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")

describe('hero headline variants', () => {
  const v = headlines(manifest, SPARK)
  it('there are three, each a sentence of words with chips between them', () => { expect(Object.keys(v)).toEqual(['a', 'b', 'c']) })
  it('variant a carries the effective cost from the manifest: "+0.76 bps"', () => {
    const h = renderToStaticMarkup(<h1>{v.a}</h1>)
    expect(text(h)).toBe('Every fill  has a cost +0.76 bps your exchange never showed.')
    expect(h).toContain('role="img"')
  })
  it('variant b names the same cost, variant c the print count of the day (2,071,461 in the manifest)', () => {
    expect(text(renderToStaticMarkup(<h1>{v.b}</h1>))).toContain('+0.76 bps')
    expect(text(renderToStaticMarkup(<h1>{v.c}</h1>))).toBe('Every past fill, held against 2,071,461 prints of its own day.')
  })
  it('the source file holds no digit outside comments, so every number in a chip is served, not written', () => {
    const src = readFileSync(join(__dirname, 'headlines.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    // the sparkline's own drawing constants (viewBox, radius, toFixed) are layout and are the only digits allowed
    const noLayout = src.replace(/toFixed\(\d\)/g, '').replace(/r="[\d.]+"/g, '').replace(/'0\.62em'|'1\.6em'/g, '').replace(/i === 0/g, '').replace(/\$\{s\.w\}|\$\{s\.h\}/g, '').replace(/0 0 /g, '').replace(/v8/g, 'v').replace(/\[[01]\]/g, '')
    expect(noLayout).not.toMatch(/\d/)
  })
  it('the subline is one sentence, past tense of what it does, no advice', () => {
    expect(SUBLINE).toBe('FillScore measures what each past fill cost against the public prints of the same second.')
    expect(SUBLINE.split('.').filter(Boolean).length).toBe(1)
  })
})
