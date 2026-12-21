import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'
import { AppWindow } from './AppWindow'
import { Card } from './Card'
import { InlineChip } from './InlineChip'
import { NavTray } from './NavTray'
import { Plate } from './Plate'
import { ProofStrip } from './ProofStrip'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = (el: ReactElement) => { act(() => root.render(el)) }

describe('Card', () => {
  it('white outer card, grey stage with the small working UI, a bold title and one sentence', () => {
    const h = renderToStaticMarkup(<Card title="Cost by day" sentence="Each bar is the cost of that day's orders."><div>mini UI</div></Card>)
    expect(h).toContain('class="v8-card"')
    expect(h).toMatch(/<div class="v8-stage"[^>]*><div>mini UI<\/div><\/div>/)
    expect(h).toContain('<h3 class="v8-card-title">Cost by day</h3>')
    expect(h).toContain('<p class="v8-card-sentence">Each bar is the cost of that day&#x27;s orders.</p>')
  })
  it('the heading level can change, and the stage is optional', () => {
    const h = renderToStaticMarkup(<Card title="Coverage" sentence="503 of 607 fills." headingLevel={2} />)
    expect(h).toContain('<h2 class="v8-card-title">')
    expect(h).not.toContain('v8-stage')
  })
})

describe('Plate (v8.1 item 3)', () => {
  const css = readFileSync(join(__dirname, 'v8.css'), 'utf8')
  const rule = (sel: string) => new RegExp(`\\[data-v8\\] ${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  it('wraps its children in one element with the plate class', () => {
    const h = renderToStaticMarkup(<Plate><p>window</p></Plate>)
    expect(h).toBe('<div class="v8-plate"><p>window</p></div>')
  })
  it('radius 28 (the plate token), fill the stage grey, a 1 px hairline', () => {
    const r = rule('.v8-plate')
    expect(r).toContain('border-radius: var(--v8-r-plate)')
    expect(r).toContain('background: var(--v8-stage)')
    expect(r).toContain('border: 1px solid var(--v8-hairline)')
    expect(css).toMatch(/--v8-r-plate: 28px;/)
    expect(css).toMatch(/--v8-stage: #F3F4F6;/)
  })
  it('padding is 12 px on a phone and 32 px from 1200 px up (so 32 px at 1440)', () => {
    expect(rule('.v8-plate')).toContain('padding: 12px')
    expect(css).toMatch(/@media \(min-width: 1200px\) \{ \[data-v8\] \.v8-plate \{ padding: 32px; \}/)
  })
})

describe('AppWindow', () => {
  it('browser chrome with decorative dots, an address, and the live content below it', () => {
    const h = renderToStaticMarkup(<AppWindow label="Trade inspector" url="fillscore.app/inspector"><p>live</p></AppWindow>)
    expect(h).toContain('role="group"')
    expect(h).toContain('aria-label="Trade inspector"')
    expect(h).toContain('fillscore.app/inspector')
    expect((h.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(1)
    expect(h).toMatch(/class="v8-window-body"[^>]*><p>live<\/p>/)
  })
})

describe('InlineChip', () => {
  it('sits in a headline at the height of the lowercase letters and has a text equivalent', () => {
    const h = renderToStaticMarkup(<InlineChip label="+0.76 bps">+0.76 bps</InlineChip>)
    expect(h).toContain('class="v8-chip"')
    expect(h).toContain('+0.76 bps')
  })
  it('a graphic chip takes its text from the label, and hides the drawing from assistive technology', () => {
    const h = renderToStaticMarkup(<InlineChip label="tape of the fill's minute" graphic><svg /></InlineChip>)
    expect(h).toContain('role="img"')
    expect(h).toContain('aria-label="tape of the fill&#x27;s minute"')
  })
})

describe('ProofStrip', () => {
  it('lists verifiable facts as links, each with a plain detail', () => {
    const h = renderToStaticMarkup(<ProofStrip items={[
      { label: 'Signed evidence', detail: 'Ed25519 packs', href: '/verify' },
      { label: 'OpenAPI 3.1', detail: 'one description file', href: 'https://example.org/openapi.json' },
    ]} />)
    expect(h).toContain('<ul')
    expect(h).toContain('href="/verify"')
    expect(h).toContain('Ed25519 packs')
    expect(h).toContain('rel="noopener noreferrer"')
    expect((h.match(/<li/g) ?? []).length).toBe(2)
  })
})

describe('NavTray', () => {
  const props = {
    links: [{ label: 'How it works', href: '/how-it-works' }, { label: 'Methodology', href: '/methodology' }],
    signIn: { label: 'Sign in', href: '/login' },
    cta: { label: 'Open the demo', href: '/demo' },
  }
  it('wordmark left, links, a text link and a dark pill button right', () => {
    const h = renderToStaticMarkup(<NavTray {...props} current="/methodology" />)
    expect(h).toContain('<nav')
    expect(h).toContain('aria-label="Main"')
    expect(h).toContain('FillScore')
    expect(h).toMatch(/href="\/methodology"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/methodology"/)
    expect(h).toContain('Sign in')
    expect(h).toMatch(/v8-btn[^>]*data-variant="primary"[^>]*>Open the demo|data-variant="primary"[^>]*>Open the demo/)
  })
  it('on a phone a menu button opens the links and says whether it is open', () => {
    mount(<NavTray {...props} />)
    const btn = host.querySelector('button[aria-controls]') as HTMLButtonElement
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    act(() => btn.click())
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })
})

describe('AppShell', () => {
  const nav = [{ id: 'home', label: 'Home', href: '/app' }, { id: 'costs', label: 'Costs', href: '/app/costs' }]
  it('sidebar of nouns, a top bar with the title, one main landmark with the white content area', () => {
    const h = renderToStaticMarkup(<AppShell nav={nav} activeId="costs" title="Costs" banner={<p>Demo account</p>}><p>content</p></AppShell>)
    expect(h).toContain('<aside')
    expect(h).toMatch(/href="\/app\/costs"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/app\/costs"/)
    expect(h).not.toMatch(/href="\/app"[^>]*aria-current/)
    expect((h.match(/<main/g) ?? []).length).toBe(1)
    expect(h).toContain('<h1')
    expect(h).toContain('Demo account')
    expect(h).toMatch(/<main[^>]*id="v8-main"/)
    expect(h).toContain('href="#v8-main"') // skip link
    expect(h).toContain('content')
  })
})
