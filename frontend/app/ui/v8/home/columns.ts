export type Column = { top: number; height: number } | null

/** Where each served tick sits from the top of the box (0 = the top tick, 1 = the bottom one) on the served axis. Layout only. */
export function tickTops(ticks: Array<{ usd: number }>, domain: { min: number; max: number }): number[] {
  const span = domain.max - domain.min
  return ticks.map((t) => (span === 0 ? 0 : (domain.max - t.usd) / span))
}

/** The days that get a date under the chart: every step-th from the first, step = ceil(n / 6), so about six labels however many days. */
export function dateTickIndexes(n: number): number[] {
  const step = Math.max(1, Math.ceil(n / 6))
  return Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0)
}

/**
 * Where each served value sits in a box of height 1: a zero line, columns rising above it for a positive value and hanging below it for a
 * negative one. Layout only; the printed figures are the server's strings. A value that is not served has no column.
 */
export function columnLayout(values: Array<number | null>, domain?: { min: number; max: number }): { zero: number; cols: Column[] } {
  const nums = values.filter((v): v is number => v !== null)
  // the served axis (its first and last tick) when there is one, so the gridlines and the columns share one scale
  const hi = domain ? domain.max : Math.max(0, ...nums)
  const lo = domain ? domain.min : Math.min(0, ...nums)
  const span = hi - lo
  if (span === 0) return { zero: 1, cols: values.map((v) => (v === null ? null : { top: 0, height: 0 })) }
  const zero = hi / span
  return {
    zero,
    cols: values.map((v) => (v === null ? null : v >= 0 ? { top: zero - v / span, height: v / span } : { top: zero, height: -v / span })),
  }
}
