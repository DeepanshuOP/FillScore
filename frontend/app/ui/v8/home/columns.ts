export type Column = { top: number; height: number } | null

/**
 * Where each served value sits in a box of height 1: a zero line, columns rising above it for a positive value and hanging below it for a
 * negative one. Layout only; the printed figures are the server's strings. A value that is not served has no column.
 */
export function columnLayout(values: Array<number | null>): { zero: number; cols: Column[] } {
  const nums = values.filter((v): v is number => v !== null)
  const hi = Math.max(0, ...nums)
  const lo = Math.min(0, ...nums)
  const span = hi - lo
  if (span === 0) return { zero: 1, cols: values.map((v) => (v === null ? null : { top: 0, height: 0 })) }
  const zero = hi / span
  return {
    zero,
    cols: values.map((v) => (v === null ? null : v >= 0 ? { top: zero - v / span, height: v / span } : { top: zero, height: -v / span })),
  }
}
