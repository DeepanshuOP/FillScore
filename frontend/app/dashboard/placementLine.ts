/**
 * The receipt's placement sentence (design v5, orders of 2026-11-26, step 2). When an order was placed before the window of public
 * trades the chart shows, the placement is written above the chart instead of drawn off the axis. Both times are served (the order's
 * createdAt and the first fill's time); the only derived figure is their difference, one subtraction. A negative difference, or a
 * missing time, gives no sentence: nothing is invented.
 */
export function formatGap(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  const s = ms / 1000
  if (s < 10) { const one = s.toFixed(1); if (Number(one) < 10) return `${one} s` }
  if (s < 60) return `${Math.round(s)} s`
  const total = Math.round(s)
  if (total < 3600) {
    const m = Math.floor(total / 60), r = total % 60
    return r === 0 ? `${m} min` : `${m} min ${r} s`
  }
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60)
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

export function placementLine(placedMs: number, firstFillMs: number): string | null {
  if (!Number.isFinite(placedMs) || !Number.isFinite(firstFillMs)) return null
  const gap = firstFillMs - placedMs
  if (gap < 0) return null
  return `Order placed ${new Date(placedMs).toISOString().slice(11, 19)} UTC, ${formatGap(gap)} before the first fill`
}
