import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NavStrip } from './NavStrip'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Under 900 px the sidebar is a strip of the same links (v8.1 item 8): every label on one line, the strip scrolls sideways, a fade at the
// right edge says there is more, and the active tab is scrolled into view. jsdom has no layout, so the measurements are given by hand.
const nav = [
  { id: 'home', label: 'Home', href: '/app' }, { id: 'orders', label: 'Orders', href: '/app/orders' }, { id: 'costs', label: 'Costs', href: '/app/costs' },
  { id: 'flagged', label: 'Flagged orders', href: '/app/flagged' }, { id: 'comparisons', label: 'Comparisons', href: '/app/comparisons' }, { id: 'reports', label: 'Reports', href: '/app/reports' },
]
let host: HTMLDivElement
let root: Root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })

const measure = (el: Element, props: Record<string, number>) => { for (const [k, v] of Object.entries(props)) Object.defineProperty(el, k, { configurable: true, writable: true, value: v }) }
/** Mount with fixed measurements: a 390 px strip 600 px wide, the "Flagged orders" tab at 300 and 110 wide. */
async function mountMeasured(activeId: string) {
  // jsdom has no scrolling: a stored scrollLeft stands in for it
  Object.defineProperty(HTMLElement.prototype, 'scrollLeft', { configurable: true, get() { return (this as { _sl?: number })._sl ?? 0 }, set(v: number) { (this as { _sl?: number })._sl = v } })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList?.contains('v8-strip') ? 390 : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return this.classList?.contains('v8-strip') ? 600 : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get() { return this.textContent === 'Flagged orders' ? 300 : this.textContent === 'Home' ? 0 : 480 } })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.textContent === 'Flagged orders' ? 110 : 70 } })
  await act(async () => { root.render(<NavStrip nav={nav} activeId={activeId} />) })
}

describe('NavStrip', () => {
  it('the same links as the sidebar, in order, the active one marked', async () => {
    await mountMeasured('costs')
    const links = [...host.querySelectorAll('a')]
    expect(links.map((a) => a.textContent)).toEqual(['Home', 'Orders', 'Costs', 'Flagged orders', 'Comparisons', 'Reports'])
    expect(links.filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual(['Costs'])
    expect(host.querySelector('ul')?.getAttribute('aria-label')).toBe('Pages')
  })
  it('the active tab is scrolled into view, centred: 300 - (390 - 110) / 2 = 160', async () => {
    await mountMeasured('flagged')
    expect((host.querySelector('.v8-strip') as HTMLElement).scrollLeft).toBe(160)
  })
  it('the first tab needs no scrolling (a centred 0 - (390 - 70) / 2 is below 0: the strip stays at 0)', async () => {
    await mountMeasured('home')
    expect((host.querySelector('.v8-strip') as HTMLElement).scrollLeft).toBe(0)
  })
  it('the fade shows while there is more to the right and goes at the end: 0 + 390 < 600, then 210 + 390 = 600', async () => {
    await mountMeasured('home')
    const wrap = host.querySelector('.v8-strip-wrap') as HTMLElement
    expect(wrap.getAttribute('data-end')).toBe('false')
    const strip = host.querySelector('.v8-strip') as HTMLElement
    measure(strip, { scrollLeft: 210 })
    await act(async () => { strip.dispatchEvent(new Event('scroll')) })
    expect(wrap.getAttribute('data-end')).toBe('true')
  })
  it('a strip that fits has no fade: 390 wide inside 390', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 390 } })
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get() { return 390 } })
    await act(async () => { root.render(<NavStrip nav={nav} activeId="home" />) })
    expect((host.querySelector('.v8-strip-wrap') as HTMLElement).getAttribute('data-end')).toBe('true')
  })
})

describe('the strip in CSS', () => {
  const css = readFileSync(join(__dirname, 'v8.css'), 'utf8')
  const rule = (sel: string) => css.split('\n').filter((l) => l.includes(sel)).join(' ')
  it('every tab is one line and never shrinks; the strip scrolls sideways with its scrollbar hidden', () => {
    expect(rule('.v8-strip .v8-navlink')).toMatch(/white-space: nowrap/)
    expect(rule('.v8-strip li')).toMatch(/flex: 0 0 auto/)
    expect(rule('.v8-strip {')).toMatch(/overflow-x: auto/)
    expect(css).toMatch(/\.v8-strip\s*\{[^}]*scrollbar-width: none/)
  })
  it('a fade at the right edge while there is more, none at the end, and it does not take clicks', () => {
    expect(css).toMatch(/\.v8-strip-wrap\[data-end="false"\]::after\s*\{[^}]*linear-gradient\(to right[^}]*pointer-events: none/)
  })
})
