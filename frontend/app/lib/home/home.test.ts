import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildHomeData } from '../../../e2e-shots/home-data'
import committed from './home-data.json'
import { barBox, playPoints, STOPS, stopToX, timeToX } from './playModel'

describe('the home page data', () => {
  it('is exactly what the generator cuts from the offline demo build', () => {
    expect(committed).toEqual(JSON.parse(JSON.stringify(buildHomeData())))
  })
  it('states the known totals of demo-moderate', () => {
    // docs/STATUS and the locked demo build: $52.08, 11.7 bps, 245 orders, A 93.4 with the range 92.5 to 94.1
    expect(committed.total).toEqual({ usd: '$52.08', bps: '11.7 bps', orders: '245' })
    const t = committed.traders.find((x) => x.id === 'demo-moderate')!
    expect([t.letter, t.score.text, t.low.text, t.high.text]).toEqual(['A', '93.4', '92.5', '94.1'])
  })
  it('the three parts of every day add up to its total, and the 31 totals to $52.08', () => {
    for (const d of committed.days) if (d.usd !== null) expect(d.fees! + d.unfilled! + d.execution!, d.day).toBeCloseTo(d.usd, 6)
    expect(committed.days.reduce((s, d) => s + (d.usd ?? 0), 0)).toBeCloseTo(52.08, 2)
  })
  it('the ledger counts every order placed, as /demo does: 144, 245 and 311 (one of the 311 was not measured)', () => {
    expect(committed.traders.map((t) => t.orders)).toEqual(['144', '245', '311'])
  })
  it('the record of the fill hashes to the hash beside it', () => {
    const { sha256, ...record } = committed.record
    expect(createHash('sha256').update(JSON.stringify(record)).digest('hex')).toBe(sha256)
  })
})

describe('the public tiles', () => {
  const dir = join(__dirname, '../../../public/trade')
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { tiles: Record<string, { file: string; sha256: string; kind: string }> }
  it('every tile the page serves has the hash its manifest states, and the manifest is the lab manifest', () => {
    for (const t of Object.values(manifest.tiles)) {
      if (t.kind === 'month') continue   // not used by the home, not published
      expect(createHash('sha256').update(readFileSync(join(dir, t.file))).digest('hex'), t.file).toBe(t.sha256)
    }
    expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe(readFileSync(join(__dirname, '../../design-lab/v7/tiles/manifest.json'), 'utf8'))
  })
})

describe('the time axis of the five minutes', () => {
  it('hand values: 5 s before at 0, the fill at 0.2389, 1 s after at 0.3314, 300 s after at 1', () => {
    expect(timeToX(-5)).toBeCloseTo(0, 6)
    expect(timeToX(0)).toBeCloseTo(0.2389, 4)
    expect(timeToX(1)).toBeCloseTo(0.3314, 4)
    expect(timeToX(300)).toBeCloseTo(1, 6)
    expect(timeToX(9999)).toBe(1)
  })
  it('a place between two steps is between their two times', () => {
    expect(stopToX(0)).toBe(STOPS[0])
    expect(stopToX(4)).toBe(1)
    expect(stopToX(1.5)).toBeCloseTo((STOPS[1] + STOPS[2]) / 2, 9)
    expect(stopToX(-3)).toBe(STOPS[0])
    expect(stopToX(9)).toBe(1)
  })
  it('one slice keeps its lowest and its highest print, in time order', () => {
    // fill at 1000 ms; three prints in the same slice (bins = 1): prices 5, 9, 2 -> keep 9 then 2; y in a box from 0 to 10: 0.1 and 0.8
    const p = playPoints([1000, 1001, 1002], [5, 9, 2], [1, 0, 1], 1000, 0, 10, 1)
    expect(p.map((q) => [q.y, q.buy])).toEqual([[0.1, false], [0.8, true]])
  })
  it('a bar from -10 to 5 in a box of 20 each way starts at 0.25 and is 0.375 wide', () => {
    expect(barBox(-10, 5, 20)).toEqual({ left: 0.25, width: 0.375 })
    expect(barBox(5, -10, 20)).toEqual({ left: 0.25, width: 0.375 })
  })
})
