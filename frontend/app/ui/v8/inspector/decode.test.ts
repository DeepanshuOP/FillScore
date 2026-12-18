import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeDensity, decodePrints } from './decode'

const TILES = join(__dirname, '../../../design-lab/v7/tiles')
const manifest = JSON.parse(readFileSync(join(TILES, 'manifest.json'), 'utf8'))
const ab = (name: string) => { const b = readFileSync(join(TILES, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }

describe('decodeDensity (hand-encoded bytes)', () => {
  // u32 LE count 2; six column widths, all 1 byte; then the columns in the order step, row, buy count, sell count, buy volume, sell volume.
  // steps [3, 2] -> columns 3 and 3 + 2 = 5 (the step is the column minus the previous cell's column)
  const bytes = Uint8Array.from([2, 0, 0, 0, 1, 1, 1, 1, 1, 1, 3, 2, 7, 9, 1, 0, 2, 4, 10, 0, 20, 40])
  it('reads columns, rows, counts and volumes of each cell', () => {
    const d = decodeDensity(bytes.buffer)
    expect(Array.from(d.ti)).toEqual([3, 5])
    expect(Array.from(d.pi)).toEqual([7, 9])
    expect(Array.from(d.buyN)).toEqual([1, 0])
    expect(Array.from(d.sellN)).toEqual([2, 4])
    expect(Array.from(d.buyVol)).toEqual([10, 0])
    expect(Array.from(d.sellVol)).toEqual([20, 40])
  })
  it('reads a 2-byte column little endian: step 0x0102 = 258', () => {
    // widths [2,1,1,1,1,1]; one cell; step bytes 02 01 -> 0x0102 = 258
    const b = Uint8Array.from([1, 0, 0, 0, 2, 1, 1, 1, 1, 1, 2, 1, 5, 1, 1, 7, 8])
    expect(Array.from(decodeDensity(b.buffer).ti)).toEqual([258])
  })
  it('refuses trailing bytes (a corrupt tile is an error, not a drawing)', () => {
    const b = Uint8Array.from([...bytes, 9])
    expect(() => decodeDensity(b.buffer)).toThrow(/trailing/)
  })
})

describe('decodePrints (hand-encoded bytes)', () => {
  // count 3; time width 1, price width 1 (signed); time steps [5, 10, 0] from t0 = 1000 -> 1005, 1015, 1015;
  // relative prices (int8) [0, -1 (0xFF), 2] from ref 4000 -> 4000, 3999, 4002; flags = bucket * 2 + buyer-initiated: [1, 4, 7]
  //   1 = bucket 0, buyer; 4 = bucket 2, seller; 7 = bucket 3, buyer.
  const bytes = Uint8Array.from([3, 0, 0, 0, 1, 1, 5, 10, 0, 0, 255, 2, 1, 4, 7])
  it('reads time, price, side and size bucket', () => {
    const p = decodePrints(bytes.buffer, 1000, 4000)
    expect(Array.from(p.ts)).toEqual([1005, 1015, 1015])
    expect(Array.from(p.ticks)).toEqual([4000, 3999, 4002])
    expect(Array.from(p.buy)).toEqual([1, 0, 1])
    expect(Array.from(p.bucket)).toEqual([0, 2, 3])
  })
  it('an empty tile has no prints', () => {
    const p = decodePrints(Uint8Array.from([0, 0, 0, 0, 1, 1]).buffer, 0, 0)
    expect(p.ts.length).toBe(0)
  })
})

describe('the committed tiles decode to what the manifest says', () => {
  it('day24h: 5,869 cells; the sums equal the manifest totals (891,252 buyer-initiated, 1,180,209 seller-initiated prints)', () => {
    const d = decodeDensity(ab('day24h.bin'))
    expect(d.ti.length).toBe(manifest.tiles.day24h.cells)
    expect(d.buyN.reduce((a, b) => a + b, 0)).toBe(manifest.tiles.day24h.totals.buyN)
    expect(d.sellN.reduce((a, b) => a + b, 0)).toBe(manifest.tiles.day24h.totals.sellN)
    expect(d.buyVol.reduce((a, b) => a + b, 0)).toBe(manifest.tiles.day24h.totals.buyVolUnits)
    expect(Math.max(...d.ti)).toBeLessThan(manifest.tiles.day24h.grid.nT)
    expect(Math.max(...d.pi)).toBeLessThan(manifest.tiles.day24h.grid.nP)
  })
  it('hour2h: the sums equal the manifest totals', () => {
    const d = decodeDensity(ab('hour2h.bin'))
    expect(d.ti.length).toBe(manifest.tiles.hour2h.cells)
    expect(d.buyN.reduce((a, b) => a + b, 0)).toBe(manifest.tiles.hour2h.totals.buyN)
    expect(d.sellN.reduce((a, b) => a + b, 0)).toBe(manifest.tiles.hour2h.totals.sellN)
  })
  for (const name of ['prints1min', 'prints10s', 'act34'] as const) {
    it(`${name}: the print count, a first print inside the window and ascending times`, () => {
      const t = manifest.tiles[name]
      const p = decodePrints(ab(`${name}.bin`), t.t0Ms, t.refTicks)
      expect(p.ts.length).toBe(t.count)
      expect(p.ts[0]).toBeGreaterThanOrEqual(t.t0Ms)
      expect(p.ts[p.ts.length - 1]).toBeLessThanOrEqual(t.t1Ms)
      for (let i = 1; i < p.ts.length; i++) expect(p.ts[i]).toBeGreaterThanOrEqual(p.ts[i - 1])
    })
  }
})
