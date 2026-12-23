/**
 * The dates under a chart with one column per day. The first and the last day are always named and lie inside the plot: the first label
 * starts at the plot's left edge, the last one ends at its right edge, and the ones between are centred on their column. Layout only.
 * A label is about 38 px wide ("Jan 31") or 76 px with its year, and the narrowest plot is about 260 px (a 360 px phone), so six short
 * or three long labels are the most that fit under their own columns; more days than that share two to five.
 */
export type DayLabel = { index: number; align: 'start' | 'center' | 'end' }

export function dayLabels(n: number, withYear = false): DayLabel[] {
  if (n <= (withYear ? 3 : 6)) return Array.from({ length: Math.max(0, n) }, (_, index) => ({ index, align: 'center' as const }))
  const k = withYear ? (n < 9 ? 2 : 3) : n < 13 ? 4 : 5
  return Array.from({ length: k }, (_, i) => ({ index: Math.round((i * (n - 1)) / (k - 1)), align: i === 0 ? 'start' as const : i === k - 1 ? 'end' as const : 'center' as const }))
}

/** Where a label goes in a row as wide as the plot, as inline styles. */
export function dayLabelStyle(l: DayLabel, n: number): { left?: string; right?: string; transform?: string } {
  if (l.align === 'start') return { left: '0' }
  if (l.align === 'end') return { right: '0' }
  return { left: `${((l.index + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }
}
