/**
 * The home (design v9) as the server sends it. Every figure comes from the committed home-data.json, whose own values are checked by
 * lib/home/home.test.ts; here: the provenance is stated beside the figures, each control works, and no text is lost on the way.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import data from '../../lib/home/home-data.json'
import { heroEntries } from '../../lib/landing/heroData'
import { AskDemo, markValues } from './AskDemo'
import { DayChart } from './DayChart'
import { HashPanel } from './HashPanel'
import { OrderPlot } from './OrderPlot'
import { Bento, Traders } from './Sections'

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('sections with demo figures', () => {
  it('state the synthetic trader, and that unfilled orders are modelled', () => {
    const t = text(renderToStaticMarkup(<Bento />))
    expect(t).toContain('Synthetic trader, real Binance prices of January 2024.')
    expect(t).toContain('their cost is modelled')
    expect(t).toContain('at the published rate')
    expect(text(renderToStaticMarkup(<Traders />))).toContain('Three synthetic traders on real Binance prices')
  })
  it('the ledger prints each measured score with its range, and links to that account', () => {
    const html = renderToStaticMarkup(<Traders />)
    for (const t of data.traders) {
      expect(html).toContain(`href="/app?userId=${t.id}"`)
      expect(text(html)).toContain(`${t.score.text} of 100, range ${t.low.text} to ${t.high.text}`)
    }
  })
})

describe('markValues', () => {
  it('marks the placed figures in order and changes no word', () => {
    const parts = markValues('It cost $5.00, or 5.00 bps.', ['$5.00', '5.00 bps'])
    expect(parts).toEqual([{ text: 'It cost ', placed: false }, { text: '$5.00', placed: true }, { text: ', or ', placed: false }, { text: '5.00 bps', placed: true }, { text: '.', placed: false }])
    for (const r of data.ask) expect(markValues(r.answer, r.values).map((p) => p.text).join('')).toBe(r.answer)
  })
})

describe('controls', () => {
  let host: HTMLDivElement, root: ReturnType<typeof createRoot>
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
  })
  afterEach(async () => { await act(async () => root.unmount()); host.remove() })
  const show = (node: React.ReactNode) => act(async () => root.render(node))
  const press = (el: Element, key: string) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)) })

  it('hash panel: an edited digit says it is edited and no longer matches; the recorded price comes back', async () => {
    await show(<HashPanel record={data.record} />)
    await settle()
    expect(host.textContent).toContain('Price, as recorded')
    expect(host.textContent).toContain('Matches the recorded hash.')
    await act(async () => host.querySelector<HTMLButtonElement>('.s-digits button')!.click())
    await settle()
    expect(host.textContent).toContain('Price, edited by you')
    expect(host.querySelector('[role="status"]')!.textContent).toMatch(/^Does not match: \d+ of 64 characters differ\.$/)
    await act(async () => host.querySelector<HTMLButtonElement>('.s-hash-foot button')!.click())
    await settle()
    expect(host.textContent).toContain('Matches the recorded hash.')
  })
  it('day chart: one slider; the keys name each day with its served figure', async () => {
    await show(<DayChart days={data.days} start={3} />)
    expect(host.querySelector('.s-days-dates')!.lastElementChild!.getAttribute('style')).toBe('right: 0px;')   // the last date ends at the plot's edge
    expect(host.querySelector('.s-days-split')!.textContent).toBe(`Fees ${data.days[3].feesText}Unfilled ${data.days[3].unfilledText}Execution ${data.days[3].executionText}`)
    const s = host.querySelector('[role="slider"]')!
    await press(s, 'Home')
    expect(s.getAttribute('aria-valuetext')).toContain(`${data.days[0].label}: ${data.days[0].text}`)
    await press(s, 'ArrowRight')
    expect(s.getAttribute('aria-valuetext')).toContain(`${data.days[1].label}: ${data.days[1].text}`)
    await press(s, 'End')
    expect(s.getAttribute('aria-valuenow')).toBe('31')
  })
  it('recorded questions: choosing one shows its recorded answer and says it is recorded', async () => {
    await show(<AskDemo runs={data.ask} />)
    await act(async () => host.querySelectorAll<HTMLButtonElement>('.s-ask-list button')[1].click())
    expect(host.querySelector('.s-ask-answer p')!.textContent).toBe(data.ask[1].answer)
    expect(host.textContent).toContain('Recorded answer.')
  })
  it('order plot: starts on the first fill and steps through every print in time order', async () => {
    const priced = heroEntries().filter((e) => e.kind !== 'quote')
    await show(<OrderPlot />)
    const s = host.querySelector('[role="slider"]')!
    expect(s.getAttribute('aria-valuetext')).toBe('20:41:41.679 UTC, the order sold 0.00072 BTC at 41,918.00, fill 1 of 2')
    await press(s, 'End')
    expect(s.getAttribute('aria-valuenow')).toBe(String(priced.length))
    expect(host.querySelectorAll('.s-order-plot i')).toHaveLength(priced.length)
  })
})
