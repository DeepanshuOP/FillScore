// @vitest-environment node
import { readdirSync, readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { FRAMES } from './frames'

// Gate 1 storyboard: 8 monochrome frames built from the Gate 0 frames (ml-service/design_v7/storyboard.py).
// A PNG starts with an 8-byte signature, then the IHDR chunk: width at byte 16, height at 20, colour type at byte 25
// (0 = greyscale, 2 = RGB). The frames must be greyscale 1600x1000 so the storyboard judges structure, not colour.
const IMAGES = path.join(__dirname, 'images')

describe('storyboard images', () => {
  it('lists exactly 8 frames, in act order, each with a file', () => {
    expect(FRAMES).toHaveLength(8)
    expect(FRAMES.map(f => f.act)).toEqual(['Act 1', 'Act 2', 'Act 2', 'Act 3', 'Act 4', 'Act 4', 'Reverse zoom', 'Handoff'])
    expect(readdirSync(IMAGES).filter(n => n.endsWith('.png')).sort()).toEqual(FRAMES.map(f => f.file).sort())
  })
  it('every file is a 1600x1000 greyscale PNG', () => {
    for (const f of FRAMES) {
      const b = readFileSync(path.join(IMAGES, f.file))
      expect([...b.subarray(0, 8)], f.file).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
      expect(b.readUInt32BE(16), `${f.file} width`).toBe(1600)
      expect(b.readUInt32BE(20), `${f.file} height`).toBe(1000)
      expect(b[25], `${f.file} colour type`).toBe(0)
    }
  })
  it('each frame says where on the scroll it sits and what moves and what holds', () => {
    for (const f of FRAMES) {
      expect(f.scroll.length, f.file).toBeGreaterThan(0)
      expect(f.moves.length, f.file).toBeGreaterThan(0)
      expect(f.holds.length, f.file).toBeGreaterThan(0)
    }
  })
})
