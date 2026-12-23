/** Pure layout helpers of the Trade Inspector: camera, scales, ticks, search. They place served values on a screen; they compute no figure. */

export type View = { t0: number; t1: number; pLo: number; pHi: number }
export type Rect = { x: number; y: number; w: number; h: number }

/** Index of the time nearest to `t` in an ascending list: the first of equal times, the earlier of a tie, -1 when the list is empty. */
export function nearestIndex(ts: ArrayLike<number>, t: number): number {
  const n = ts.length
  if (n === 0) return -1
  let lo = 0
  let hi = n
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (ts[mid] < t) lo = mid + 1; else hi = mid } // first index with ts >= t
  if (lo === 0) return 0
  if (lo === n) return n - 1
  return (t - ts[lo - 1]) <= (ts[lo] - t) ? lo - 1 : lo
}

export function easeInOut(u: number): number {
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
}

/** The camera between two views: the span moves in log scale (a zoom by powers of ten), the centre moves linearly. */
export function lerpView(a: View, b: View, u: number): View {
  if (u <= 0) return { ...a }
  if (u >= 1) return { ...b }
  const axis = (a0: number, a1: number, b0: number, b1: number): [number, number] => {
    const sa = a1 - a0
    const sb = b1 - b0
    const span = Math.exp(Math.log(sa) + (Math.log(sb) - Math.log(sa)) * u)
    const c = (a0 + a1) / 2 + ((b0 + b1) / 2 - (a0 + a1) / 2) * u
    return [c - span / 2, c + span / 2]
  }
  const [t0, t1] = axis(a.t0, a.t1, b.t0, b.t1)
  const [pLo, pHi] = axis(a.pLo, a.pHi, b.pLo, b.pHi)
  return { t0, t1, pLo, pHi }
}

export type Focus = { t: number; p: number }

/**
 * The camera between two views that keeps one point in sight: the spans move in log scale, and the point's place in the window (a share of
 * its width and height) moves linearly from its place in `a` to its place in `b`. A point inside both windows never leaves the window.
 */
export function lerpAround(a: View, b: View, focus: Focus, u: number): View {
  if (u <= 0) return { ...a }
  if (u >= 1) return { ...b }
  const axis = (a0: number, a1: number, b0: number, b1: number, at: number): [number, number] => {
    const sa = a1 - a0, sb = b1 - b0
    const span = Math.exp(Math.log(sa) + (Math.log(sb) - Math.log(sa)) * u)
    const place = ((at - a0) / sa) * (1 - u) + ((at - b0) / sb) * u
    return [at - place * span, at - place * span + span]
  }
  const [t0, t1] = axis(a.t0, a.t1, b.t0, b.t1, focus.t)
  const [pLo, pHi] = axis(a.pLo, a.pHi, b.pLo, b.pHi, focus.p)
  return { t0, t1, pLo, pHi }
}

/** Where a camera is on its way through several views: `u` of the whole way, each part as long as its zoom factor in log scale. */
export function tourAt(views: readonly View[], focus: Focus, u: number): { i: number; v: number; view: View } {
  const last = views.length - 2
  const parts = views.slice(1).map((w, i) => Math.abs(Math.log((views[i].t1 - views[i].t0) / (w.t1 - w.t0))))
  let rest = Math.min(1, Math.max(0, u)) * parts.reduce((s, p) => s + p, 0)
  let i = 0
  while (i < last && rest >= parts[i]) { rest -= parts[i]; i++ }
  const v = parts[i] > 0 ? Math.min(1, rest / parts[i]) : u
  return { i, v, view: lerpAround(views[i], views[i + 1], focus, v) }
}

const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c) }

/**
 * How strongly the two tiles of a zoom are drawn at `v` of the way. Going in, the wide tile stays until the last fifth, because the narrow
 * one covers the window only at the end; going out is the same way backwards.
 */
export function tileAlphas(v: number, out: boolean): { from: number; to: number } {
  const wide = 1 - smooth(((out ? 1 - v : v) - 0.8) / 0.2)
  const narrow = smooth(((out ? 1 - v : v) - 0.55) / 0.3)
  return out ? { from: narrow, to: wide } : { from: wide, to: narrow }
}

/**
 * The share of buyer and seller colour, from how crowded the marks are: 1 up to 4 trades per pixel of width, 0 from 9, in log scale between.
 * More crowded than that they overlap into one brownish band, so the field is one neutral line instead.
 */
export function colourShare(tradesPerPx: number): number {
  return Math.min(1, Math.max(0, Math.log(9 / tradesPerPx) / Math.log(9 / 4)))
}

/**
 * The price window along a zoom, fitted to the prices on screen at each step so the line stays in the frame. `need` is the lowest and the
 * highest price in the time window of each step. Its distances above and below the fill are smoothed in log scale over `radius` steps on
 * each side, because an extreme that leaves the window would make the frame jump; the first and the last step keep their own window.
 */
export function fitPrices(need: ReadonlyArray<{ lo: number; hi: number }>, p: number, radius: number): Array<{ lo: number; hi: number }> {
  const last = need.length - 1
  const smoothed = (pick: (n: { lo: number; hi: number }) => number, i: number) => {
    const r = Math.min(radius, i, last - i)
    let sum = 0
    for (let k = i - r; k <= i + r; k++) sum += Math.log(Math.max(1e-9, pick(need[k])))
    return Math.exp(sum / (2 * r + 1))
  }
  return need.map((_, i) => ({ lo: p - smoothed((n) => p - n.lo, i), hi: p + smoothed((n) => n.hi - p, i) }))
}

/**
 * One line through many marks: in each bucket (a pixel or a time column) only the lowest and the highest mark are kept, the one nearer to
 * the line's end first, so the line reaches every extreme and does not zigzag. Buckets come in ascending order.
 */
export function highLow(n: number, bucket: (i: number) => number, x: (i: number) => number, y: (i: number) => number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  let i = 0
  while (i < n) {
    const b = bucket(i)
    let lo = i, hi = i
    for (; i < n && bucket(i) === b; i++) { if (y(i) < y(lo)) lo = i; if (y(i) > y(hi)) hi = i }
    const end = out.length ? out[out.length - 1][1] : y(lo)
    const order = lo === hi ? [lo] : Math.abs(end - y(lo)) <= Math.abs(end - y(hi)) ? [lo, hi] : [hi, lo]
    for (const k of order) out.push([x(k), y(k)])
  }
  return out
}

export function makeScale(v: View, r: Rect) {
  const kx = r.w / (v.t1 - v.t0)
  const ky = r.h / (v.pHi - v.pLo)
  return {
    x: (t: number) => r.x + (t - v.t0) * kx,
    y: (p: number) => r.y + r.h - (p - v.pLo) * ky,
    tAt: (px: number) => v.t0 + (px - r.x) / kx,
    kx,
    ky,
  }
}

const TIME_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000, 3_600_000, 7_200_000, 10_800_000, 21_600_000]

/** The first step in the list that is at least range / target. */
export function niceTimeStep(rangeMs: number, target = 6): number {
  const raw = rangeMs / target
  return TIME_STEPS.find((s) => s >= raw) ?? TIME_STEPS[TIME_STEPS.length - 1]
}

export function timeTicks(t0: number, t1: number, step: number): number[] {
  const out: number[] = []
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t)
  return out
}

/** 1, 2 or 5 times a power of ten, the first at least range / target. */
export function niceStep(range: number, target = 5): number {
  const raw = range / target
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  for (const m of [1, 2, 5, 10]) if (m * pow >= raw - 1e-12) return m * pow
  return 10 * pow
}

export function priceTicks(lo: number, hi: number, target = 5): number[] {
  const step = niceStep(hi - lo, target)
  const out: number[] = []
  const first = Math.ceil(lo / step - 1e-9)
  for (let k = first; k * step <= hi + step * 1e-9; k++) out.push(Math.round(k * step * 1e9) / 1e9)
  return out
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** UTC clock text with only the digits the tick step needs. */
export function clockLabel(ms: number, stepMs: number): string {
  const d = new Date(ms)
  const hm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  if (stepMs >= 60_000) return hm
  const hms = `${hm}:${pad(d.getUTCSeconds())}`
  if (stepMs >= 1000) return hms
  const frac = pad(d.getUTCMilliseconds(), 3)
  return `${hms}.${stepMs >= 100 ? frac.slice(0, 1) : stepMs >= 10 ? frac.slice(0, 2) : frac}`
}
