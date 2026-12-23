/**
 * Where the fill's label card goes in the Trade Inspector. Layout only: a coarse occupancy grid of everything drawn in the plot (prints,
 * density cells, labels, the fill marker), then the free place nearest to the fill that holds the card, with a short leader line from the
 * card to the marker. The card never covers a mark when a free place exists; when none does, the least covered place is used.
 */
export type Box = { x: number; y: number; w: number; h: number }
export type Placement = { card: Box; leader: { x0: number; y0: number; x1: number; y1: number }; overlapCells: number; leaderHits: number }

export class Occupancy {
  private readonly nx: number
  private readonly ny: number
  private readonly g: Uint8Array
  private sat: Int32Array | null = null
  constructor(private readonly region: Box, readonly cell = 4, private readonly gap = 3) {
    this.nx = Math.max(1, Math.ceil(region.w / cell))
    this.ny = Math.max(1, Math.ceil(region.h / cell))
    this.g = new Uint8Array(this.nx * this.ny)
  }

  /** Cell index ranges (inclusive) of a box, clipped to the grid; null when the box is outside it. */
  private span(b: Box, pad: number) {
    const x0 = Math.floor((b.x - pad - this.region.x) / this.cell)
    const x1 = Math.floor((b.x + b.w + pad - this.region.x - 1e-9) / this.cell)
    const y0 = Math.floor((b.y - pad - this.region.y) / this.cell)
    const y1 = Math.floor((b.y + b.h + pad - this.region.y - 1e-9) / this.cell)
    if (x1 < 0 || y1 < 0 || x0 >= this.nx || y0 >= this.ny) return null
    return { x0: Math.max(0, x0), x1: Math.min(this.nx - 1, x1), y0: Math.max(0, y0), y1: Math.min(this.ny - 1, y1) }
  }

  /** Something is drawn in this box (plus the gap). */
  mark(b: Box): void {
    const s = this.span(b, this.gap)
    if (!s) return
    this.sat = null
    for (let y = s.y0; y <= s.y1; y++) this.g.fill(1, y * this.nx + s.x0, y * this.nx + s.x1 + 1)
  }

  private build(): Int32Array {
    const w = this.nx + 1
    const sat = new Int32Array(w * (this.ny + 1))
    for (let y = 0; y < this.ny; y++) {
      let row = 0
      for (let x = 0; x < this.nx; x++) { row += this.g[y * this.nx + x]; sat[(y + 1) * w + x + 1] = sat[y * w + x + 1] + row }
    }
    this.sat = sat
    return sat
  }

  /** Occupied cells under a box (no gap added). */
  count(b: Box): number {
    const s = this.span(b, 0)
    if (!s) return 0
    const sat = this.sat ?? this.build()
    const w = this.nx + 1
    return sat[(s.y1 + 1) * w + s.x1 + 1] - sat[s.y0 * w + s.x1 + 1] - sat[(s.y1 + 1) * w + s.x0] + sat[s.y0 * w + s.x0]
  }

  /** Occupied cells a segment passes through, not counting the last `skipEnd` px (the marker end). */
  hitsSegment(x0: number, y0: number, x1: number, y1: number, skipEnd = 0): number {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(1, Math.ceil(len / (this.cell / 2)))
    const seen = new Set<number>()
    for (let i = 0; i <= n; i++) {
      const u = i / n
      if (len * (1 - u) < skipEnd) break
      const cx = Math.floor((x0 + (x1 - x0) * u - this.region.x) / this.cell)
      const cy = Math.floor((y0 + (y1 - y0) * u - this.region.y) / this.cell)
      if (cx < 0 || cy < 0 || cx >= this.nx || cy >= this.ny) continue
      const k = cy * this.nx + cx
      if (this.g[k] && !seen.has(k)) seen.add(k)
    }
    return seen.size
  }
}

const dist = (fill: { x: number; y: number }, c: Box) => Math.hypot(Math.max(c.x - fill.x, 0, fill.x - (c.x + c.w)), Math.max(c.y - fill.y, 0, fill.y - (c.y + c.h)))

/** The line from the card's edge to the marker, ending `reach` px before the marker's centre. */
function leader(c: Box, fill: { x: number; y: number }, reach: number) {
  const ax = Math.min(Math.max(fill.x, c.x), c.x + c.w)
  const ay = Math.min(Math.max(fill.y, c.y), c.y + c.h)
  const len = Math.hypot(fill.x - ax, fill.y - ay)
  const k = len > reach ? (len - reach) / len : 0
  return { x0: ax, y0: ay, x1: ax + (fill.x - ax) * k, y1: ay + (fill.y - ay) * k }
}

/** While the camera moves the card keeps a given offset from the fill, held inside the plot; it does not look for a free place each frame. */
export function carryCallout(o: { region: Box; fill: { x: number; y: number }; size: { w: number; h: number }; at: { dx: number; dy: number }; reach?: number; edge?: number }): Placement {
  const { region: r, fill, size, at, reach = 9, edge = 6 } = o
  const card = {
    x: Math.min(Math.max(fill.x + at.dx, r.x + edge), r.x + r.w - size.w - edge),
    y: Math.min(Math.max(fill.y + at.dy, r.y + edge), r.y + r.h - size.h - edge),
    ...size,
  }
  return { card, leader: leader(card, fill, reach), overlapCells: 0, leaderHits: 0 }
}

/**
 * The card's place. Every position on an 8 px grid inside the region is scored: covered cells weigh 1000 each, leader cells that cross a mark
 * 300 each, and the leader's length 1 per px. The previous place is kept while it is free and costs at most 60 more than the best one, so
 * the card does not jump while the camera moves.
 */
export function placeCallout(o: { region: Box; fill: { x: number; y: number }; size: { w: number; h: number }; occ: Occupancy; prev?: Box | null; reach?: number; edge?: number }): Placement | null {
  const { region, fill, size, occ, prev = null, reach = 9, edge = 6 } = o
  if (size.w > region.w - 2 * edge || size.h > region.h - 2 * edge) return null
  const leaderOf = (c: Box) => leader(c, fill, reach)
  const score = (c: Box): Placement & { cost: number } => {
    const overlapCells = occ.count(c)
    const leader = leaderOf(c)
    const leaderHits = occ.hitsSegment(leader.x0, leader.y0, leader.x1, leader.y1, 0)
    return { card: c, leader, overlapCells, leaderHits, cost: overlapCells * 1000 + leaderHits * 300 + dist(fill, c) }
  }
  let best: (Placement & { cost: number }) | null = null
  const step = 8
  for (let y = region.y + edge; y + size.h <= region.y + region.h - edge + 1e-9; y += step) {
    for (let x = region.x + edge; x + size.w <= region.x + region.w - edge + 1e-9; x += step) {
      const s = score({ x, y, w: size.w, h: size.h })
      if (!best || s.cost < best.cost) best = s
    }
  }
  if (!best) return null
  if (prev) {
    const inside = prev.x >= region.x && prev.y >= region.y && prev.x + prev.w <= region.x + region.w && prev.y + prev.h <= region.y + region.h
    if (inside) {
      const sp = score(prev)
      if (sp.overlapCells === 0 && sp.cost <= best.cost + 60) return sp
    }
  }
  return best
}
