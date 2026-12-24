/** The two grades on the demo cards: both numbers, both labels, from the answers the API serves. The locked v1 grades are those of CLAUDE.md. */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoBody } from '../../lib/demo/store'
import home from '../../lib/home/home-data.json'
import { Traders } from '../home/Sections'
import { DemoChoice } from './DemoChoice'
import { demoCard, demoCardPaths } from './demoCard'

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',')
const card = (id: string) => { const [s, o, v] = demoCardPaths(id).map(demoBody); return demoCard(s, o, { status: 200, body: v }) }

// locked v1: 95.88542572161496 A, 84.80888516669383 B, 60.67469266790485 C
const ROWS = [['demo-disciplined', '93.7', 'A', '95.9', 'A'], ['demo-moderate', '93.4', 'A', '84.8', 'B'], ['demo-aggressive', '94.3', 'A', '60.7', 'C']] as const

describe('the demo cards show both grades with their numbers', () => {
  const initial = Object.fromEntries(ROWS.map(([id]) => [id, card(id)]))
  for (const [page, html] of [['/demo', renderToStaticMarkup(<DemoChoice initial={initial} />)], ['the home', renderToStaticMarkup(<Traders />)]] as const) {
    it(`${page}: the measured score and the earlier rule-based grade of each trader`, () => {
      const cards = html.split('<li').slice(1).map((h) => text(`<li${h}`))
      ROWS.forEach(([, score, letter, v1, v1Letter], i) => {
        expect(cards[i]).toContain(`Measured score ${score} of 100, grade ${letter}`)
        expect(cards[i]).toContain(`Earlier v1 grade ${v1} of 100, grade ${v1Letter}`)
        expect(cards[i]).toContain('Rule-based, earlier trades')
      })
    })
  }
  it('the home prints the same two grades as the stored answers', () => {
    for (const t of home.traders) {
      const c = card(t.id)
      expect(c.grade).toMatchObject({ kind: 'graded', letter: t.letter, score: t.score.value })
      expect(c.v1).toEqual({ letter: t.v1.letter, score: t.v1.value, earlier: true })
    }
  })
  it('a v1 grade that was not served reads "not computed"', () => {
    const none = { ...card('demo-moderate'), v1: null }
    expect(text(renderToStaticMarkup(<DemoChoice initial={{ 'demo-moderate': none }} />))).toContain('Earlier v1 grade not computed')
  })
})
