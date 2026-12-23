import { describe, expect, it } from 'vitest'
import { dayLabelStyle, dayLabels } from './dayLabels'

// The "Jan 31" label ran past the card at 390 px: it started at the last column and is wider than what is left of the plot.
describe('dayLabels: the first and the last day are named, inside the plot', () => {
  it('31 days: five labels at round(i x 30 / 4) = 0, 8 (7.5), 15, 23 (22.5), 30; the last one ends at the right edge', () => {
    expect(dayLabels(31)).toEqual([
      { index: 0, align: 'start' }, { index: 8, align: 'center' }, { index: 15, align: 'center' }, { index: 23, align: 'center' }, { index: 30, align: 'end' },
    ])
  })
  it('8 days: four labels at round(i x 7 / 3) = 0, 2, 5, 7', () => { expect(dayLabels(8).map((l) => l.index)).toEqual([0, 2, 5, 7]) })
  it('up to six days each have their own centred label; none for no days', () => {
    expect(dayLabels(6).map((l) => [l.index, l.align])).toEqual([0, 1, 2, 3, 4, 5].map((i) => [i, 'center']))
    expect(dayLabels(1)).toEqual([{ index: 0, align: 'center' }])
    expect(dayLabels(0)).toEqual([])
  })
  it('labels with a year are twice as wide: three of them, round(i x 60 / 2) = 0, 30, 60', () => { expect(dayLabels(61, true).map((l) => l.index)).toEqual([0, 30, 60]) })

  // the measured case, without a browser: labels 38 px (76 with the year) on plots from 260 px (a 360 px phone) to 1100 px
  it('no label leaves the plot or touches the next one, for 1 to 366 days', () => {
    for (const [withYear, w] of [[false, 38], [true, 76]] as const) for (const plot of [260, 290, 1100]) for (let n = 1; n <= 366; n++) {
      let end = -Infinity
      for (const l of dayLabels(n, withYear)) {
        const x = l.align === 'start' ? 0 : l.align === 'end' ? plot - w : ((l.index + 0.5) / n) * plot - w / 2
        expect(x, `${n} days on ${plot}`).toBeGreaterThanOrEqual(0)
        expect(x + w, `${n} days on ${plot}`).toBeLessThanOrEqual(plot)
        expect(x, `${n} days on ${plot}: label ${l.index}`).toBeGreaterThan(end)
        end = x + w
      }
    }
  })
  it('places a label by its alignment: the middle of column 15 of 31 is 15.5 / 31 = 50%', () => {
    expect(dayLabelStyle({ index: 30, align: 'end' }, 31)).toEqual({ right: '0' })
    expect(dayLabelStyle({ index: 0, align: 'start' }, 31)).toEqual({ left: '0' })
    expect(dayLabelStyle({ index: 15, align: 'center' }, 31)).toEqual({ left: '50%', transform: 'translateX(-50%)' })
  })
})
