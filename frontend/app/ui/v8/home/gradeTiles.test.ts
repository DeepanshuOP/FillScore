import { describe, expect, it } from 'vitest'
import type { TileSpec } from '../../../dashboard/tiles'
import { withGradeLabels } from './gradeTiles'

// Design v8.1 item 9: where the measured (v2) grade stands next to the rule-based (v1) grade, both are labelled and neither value
// changes. Labels and the v1 tile are built here from served fields; the figures are the tiles' and the score route's strings, copied.
const base: TileSpec[] = [
  { id: 'total', label: 'Total cost', value: '$15.00' },
  { id: 'fees', label: 'Fees', value: '$30.00' },
  { id: 'unfilled', label: 'Unfilled orders (modelled)', value: '$3.50' },
  { id: 'grade', label: 'Execution grade', value: 'A, 94.3', sub: 'of 100, measured (score 2.3.0), range 93.8 to 94.8' },
]
const graded = { kind: 'graded' as const, letter: 'A', score: 94.3, scoringVersion: 'v2.3.0' }
const v1 = { fillGrade: 'D', avgFillScore: 59.5, v1Computed: false }

describe('withGradeLabels', () => {
  it('both grades, both labelled: "Measured grade, scoring 2.3.0" and "Rule-based grade, v1, frozen", values as served', () => {
    const t = withGradeLabels(base, graded, v1)
    expect(t.map((x) => x.id)).toEqual(['total', 'fees', 'unfilled', 'grade', 'grade-v1'])
    expect(t[3]).toMatchObject({ label: 'Measured grade, scoring 2.3.0', value: 'A, 94.3' })
    expect(t[4]).toMatchObject({ label: 'Rule-based grade, v1, frozen', value: 'D, 59.5' })
  })
  it('the measured tile does not say its version twice: "measured (score 2.3.0)" leaves its note, the range stays', () => {
    expect(withGradeLabels(base, graded, v1)[3].sub).toBe('of 100, range 93.8 to 94.8')
  })
  it('the rule-based tile says what it describes: out of 100, and the earlier data when the stored audit was not recomputed', () => {
    expect(withGradeLabels(base, graded, v1)[4].sub).toBe('of 100, published grade of the earlier data')
    expect(withGradeLabels(base, graded, { ...v1, v1Computed: true })[4].sub).toBe('of 100')
  })
  it('the other tiles are untouched, in value, label and order', () => {
    const t = withGradeLabels(base, graded, v1)
    expect(t.slice(0, 3)).toEqual(base.slice(0, 3))
  })
  it('the window suffix survives: "(whole history)" stays on the measured label', () => {
    const w = base.map((x) => (x.id === 'grade' ? { ...x, label: 'Execution grade (whole history)' } : x))
    expect(withGradeLabels(w, graded, v1)[3].label).toBe('Measured grade, scoring 2.3.0 (whole history)')
  })
  it('a measured grade that was not computed keeps its words and is still labelled; the rule-based one still shows', () => {
    const none = base.map((x) => (x.id === 'grade' ? { id: 'grade' as const, label: 'Execution grade', value: 'not computed', sub: 'No measured grade yet.' } : x))
    const t = withGradeLabels(none, { kind: 'none', text: 'No measured grade yet.' }, v1)
    expect(t[3]).toEqual({ id: 'grade', label: 'Measured grade', value: 'not computed', sub: 'No measured grade yet.' })
    expect(t[4].value).toBe('D, 59.5')
  })
  it('no rule-based grade served (missing or not a number): no second tile, nothing invented; the measured tile is still labelled', () => {
    for (const score of [null, {}, { fillGrade: 'D' }, { fillGrade: 'D', avgFillScore: 'x' }, { avgFillScore: 59.5 }]) {
      const t = withGradeLabels(base, graded, score)
      expect(t).toHaveLength(4)
      expect(t[3].label).toBe('Measured grade, scoring 2.3.0')
    }
  })
  it('no word of advice or judgment in the labels', () => {
    const t = withGradeLabels(base, graded, v1)
    expect(JSON.stringify(t)).not.toMatch(/should|better|worse|improve|switch|avoid/i)
  })
})
