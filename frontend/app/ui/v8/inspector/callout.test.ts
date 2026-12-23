import { describe, expect, it } from 'vitest'
import { Occupancy, carryCallout, placeCallout, type Box } from './callout'

const REGION: Box = { x: 0, y: 0, w: 100, h: 60 } // 25 x 15 cells of 4 px

describe('carryCallout: the card rides with the fill while the camera moves', () => {
  it('keeps its offset: fill (30, 20) + (12, 10) = (42, 30); the leader ends 9 px before the marker', () => {
    const p = carryCallout({ region: REGION, fill: { x: 30, y: 20 }, size: { w: 30, h: 16 }, at: { dx: 12, dy: 10 } })
    expect(p.card).toEqual({ x: 42, y: 30, w: 30, h: 16 })
    expect(Math.hypot(p.leader.x1 - 30, p.leader.y1 - 20)).toBeCloseTo(9, 6)
  })
  it('stays inside the plot: at most 100 - 30 - 6 = 64 across and 60 - 16 - 6 = 38 down', () => {
    expect(carryCallout({ region: REGION, fill: { x: 90, y: 50 }, size: { w: 30, h: 16 }, at: { dx: 12, dy: 10 } }).card).toMatchObject({ x: 64, y: 38 })
  })
})

describe('Occupancy: a coarse grid of what is drawn', () => {
  it('a mark covers the 4 px cells it touches, padded by the gap: a 10 x 10 box at (20, 20) with gap 0 covers x 20..30 -> cells 5..7 (3 columns) and the same rows: 9 cells', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 20, y: 20, w: 10, h: 10 })
    expect(o.count({ x: 0, y: 0, w: 100, h: 60 })).toBe(9)
    expect(o.count({ x: 0, y: 0, w: 20, h: 60 })).toBe(0)
    expect(o.count({ x: 28, y: 28, w: 4, h: 4 })).toBe(1) // the single cell (7, 7)
  })
  it('a mark outside the region is ignored and a mark that crosses the edge is clipped', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 200, y: 200, w: 10, h: 10 })
    expect(o.count(REGION)).toBe(0)
    o.mark({ x: 90, y: 50, w: 40, h: 40 }) // cells x 22..24 (3), y 12..14 (3)
    expect(o.count(REGION)).toBe(9)
  })
  it('a segment is counted by the occupied cells it passes through, except the last `skipEnd` px next to the fill', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 40, y: 24, w: 8, h: 8 }) // columns 10..11, rows 6..7
    expect(o.hitsSegment(0, 28, 100, 28, 0)).toBeGreaterThan(0)
    expect(o.hitsSegment(0, 10, 100, 10, 0)).toBe(0)
    expect(o.hitsSegment(0, 28, 44, 28, 40)).toBe(0) // the only 4 px that reach the mark are skipped
  })
})

describe('placeCallout: the card goes into free space, with a leader to the fill', () => {
  const overlapOf = (o: Occupancy, c: Box) => o.count(c)

  it('a band of marks through the fill: the card sits wholly above or wholly below it', () => {
    // marks: the full-width band y 28..32 (the price trace). Gap 3 -> occupied y 25..35 -> rows 6..8 (y 24..36).
    const o = new Occupancy(REGION, 4, 3)
    o.mark({ x: 0, y: 28, w: 100, h: 4 })
    const p = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o })!
    expect(overlapOf(o, p.card)).toBe(0)
    expect(p.card.y + p.card.h <= 24 || p.card.y >= 36).toBe(true)
    expect(p.card.x).toBeGreaterThanOrEqual(0)
    expect(p.card.x + p.card.w).toBeLessThanOrEqual(100)
  })

  it('the left half is full: the card goes to the right half (the leader has to cross the marks, and the page accepts that)', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 0, y: 0, w: 50, h: 60 })
    const p = placeCallout({ region: REGION, fill: { x: 20, y: 30 }, size: { w: 30, h: 16 }, occ: o })!
    expect(overlapOf(o, p.card)).toBe(0)
    expect(p.card.x).toBeGreaterThanOrEqual(50)
  })

  it('the nearest free place wins: the free box right of a small mark is closer to the fill than the far corner', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 36, y: 20, w: 28, h: 20 }) // the marker's own cluster
    const p = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 24, h: 14 }, occ: o })!
    expect(overlapOf(o, p.card)).toBe(0)
    const cx = p.card.x + p.card.w / 2, cy = p.card.y + p.card.h / 2
    expect(Math.hypot(cx - 50, cy - 30)).toBeLessThan(40) // 40 px: not in the far corners (the corner centres are 55 to 64 px away)
  })

  it('no free place: it still returns a card inside the region, with the overlap it could not avoid', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark(REGION)
    const p = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o })!
    expect(p.overlapCells).toBeGreaterThan(0)
    expect(p.card.x).toBeGreaterThanOrEqual(0)
    expect(p.card.y + p.card.h).toBeLessThanOrEqual(60)
  })

  it('the previous place is kept while it is still free and not much farther than the best one (no jumping while the camera moves)', () => {
    const o = new Occupancy(REGION, 4, 0)
    const prev: Box = { x: 60, y: 40, w: 30, h: 16 }
    const best = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o })!
    const kept = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o, prev })!
    expect(kept.card).toEqual(prev)
    expect(best.card).not.toEqual(prev)
  })

  it('the previous place is dropped when a mark has moved onto it', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 60, y: 40, w: 30, h: 16 })
    const p = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o, prev: { x: 60, y: 40, w: 30, h: 16 } })!
    expect(p.card).not.toEqual({ x: 60, y: 40, w: 30, h: 16 })
    expect(overlapOf(o, p.card)).toBe(0)
  })

  it('the leader runs from the card to the fill and stops short of the marker: the end is `reach` px from the fill', () => {
    const o = new Occupancy(REGION, 4, 0)
    o.mark({ x: 40, y: 20, w: 20, h: 20 }) // the fill marker and its ring are a mark (radius 10), so the card stays more than `reach` px away
    const p = placeCallout({ region: REGION, fill: { x: 50, y: 30 }, size: { w: 30, h: 16 }, occ: o, reach: 9 })!
    expect(Math.hypot(p.leader.x1 - 50, p.leader.y1 - 30)).toBeCloseTo(9, 6)
  })
})
