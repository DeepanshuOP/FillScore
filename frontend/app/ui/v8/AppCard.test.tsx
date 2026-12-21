import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppCard } from './AppCard'

describe('AppCard (v8.1 item 4): the card of the app, not the marketing Card', () => {
  const h = renderToStaticMarkup(
    <AppCard title="Cost per day" subtitle="The total cost of the orders of each day." controls={<button type="button">Show table</button>}>
      <p>body</p>
    </AppCard>,
  )

  it('is a section named by its visible title', () => {
    expect(h).toMatch(/^<section class="v8-appcard" aria-labelledby="([^"]+)">/)
    const id = /aria-labelledby="([^"]+)"/.exec(h)![1]
    expect(h).toContain(`<h2 id="${id}" class="v8-appcard-title">Cost per day</h2>`)
  })

  it('the header row comes first: title and one subtitle on the left, the controls on the right', () => {
    const head = /<header class="v8-appcard-head">([\s\S]*?)<\/header>/.exec(h)![1]
    expect(head).toContain('<p class="v8-appcard-sub">The total cost of the orders of each day.</p>')
    expect(head.indexOf('v8-appcard-title')).toBeLessThan(head.indexOf('v8-appcard-sub'))
    expect(head.indexOf('v8-appcard-sub')).toBeLessThan(head.indexOf('v8-appcard-controls'))
    expect(head).toContain('<div class="v8-appcard-controls"><button type="button">Show table</button></div>')
  })

  it('the body comes below the header', () => {
    expect(h.indexOf('</header>')).toBeLessThan(h.indexOf('<div class="v8-appcard-body"><p>body</p></div>'))
  })

  it('without controls there is no controls element, and the heading level can change', () => {
    const bare = renderToStaticMarkup(<AppCard title="Coverage" subtitle="What the stored fills cover." headingLevel={3}><p>x</p></AppCard>)
    expect(bare).not.toContain('v8-appcard-controls')
    expect(bare).toMatch(/<h3 id="[^"]+" class="v8-appcard-title">Coverage<\/h3>/)
  })

  it('it is not the marketing Card: no stage, no card-body class', () => {
    expect(h).not.toContain('v8-stage')
    expect(h).not.toContain('v8-card')
  })
})
