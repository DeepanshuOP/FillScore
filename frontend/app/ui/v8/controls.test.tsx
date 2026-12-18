import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { CodeCard } from './CodeCard'
import { PillBadge } from './PillBadge'
import { SegmentedTabs } from './SegmentedTabs'
import { ViewToggle } from './ViewToggle'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = (el: ReactElement) => { act(() => root.render(el)) }
const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })) })
const click = (el: Element) => act(() => { (el as HTMLElement).click() })

describe('Button', () => {
  it('is a button of type button by default, with its variant and size on the element', () => {
    const h = renderToStaticMarkup(<Button>Open the demo</Button>)
    expect(h).toMatch(/^<button type="button"/)
    expect(h).toContain('data-variant="primary"')
    expect(h).toContain('data-size="md"')
    expect(h).toContain('Open the demo')
  })
  it('renders a link when it has an href, and marks an outside address with rel', () => {
    const a = renderToStaticMarkup(<Button href="/verify" variant="secondary" size="lg">Verify a report</Button>)
    expect(a).toMatch(/^<a /)
    expect(a).toContain('href="/verify"')
    expect(a).toContain('data-variant="secondary"')
    expect(a).toContain('data-size="lg"')
    const ext = renderToStaticMarkup(<Button href="https://pypi.org/project/fillscore-metrics/" variant="ghost">PyPI</Button>)
    expect(ext).toContain('rel="noopener noreferrer"')
  })
  it('a disabled button says so to assistive technology', () => {
    expect(renderToStaticMarkup(<Button disabled>Wait</Button>)).toContain('disabled')
  })
})

describe('PillBadge', () => {
  it('shows an optional label chip and one line of text', () => {
    const h = renderToStaticMarkup(<PillBadge label="Live">Real Binance prints · Signed evidence</PillBadge>)
    expect(h).toContain('class="v8-pill"')
    expect(h).toContain('<span class="v8-pill-label">Live</span>')
    expect(h).toContain('Real Binance prints · Signed evidence')
  })
})

const ITEMS = [{ id: '24h', label: '24h' }, { id: '1h', label: '1h' }, { id: '1m', label: '1m' }, { id: '10s', label: '10s' }]

describe('SegmentedTabs', () => {
  it('server markup: a tablist, one selected tab, a roving tab stop, and a first-paint fallback for the selected tab', () => {
    const h = renderToStaticMarkup(<SegmentedTabs label="Zoom level" items={ITEMS} value="1h" onChange={() => {}} />)
    expect(h).toContain('role="tablist"')
    expect(h).toContain('aria-label="Zoom level"')
    expect((h.match(/role="tab"/g) ?? []).length).toBe(4)
    expect((h.match(/aria-selected="true"/g) ?? []).length).toBe(1)
    expect(h).toMatch(/aria-selected="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-selected="true"/)
    expect((h.match(/tabindex="-1"/g) ?? []).length).toBe(3)
    expect(h).toContain('data-indicator="off"')
  })
  it('a click selects that tab', () => {
    const on = vi.fn()
    mount(<SegmentedTabs label="Zoom level" items={ITEMS} value="24h" onChange={on} />)
    click(host.querySelectorAll('[role="tab"]')[2])
    expect(on).toHaveBeenCalledWith('1m')
  })
  it('arrow keys, Home and End move the selection (wrapping at the ends)', () => {
    const on = vi.fn()
    mount(<SegmentedTabs label="Zoom level" items={ITEMS} value="1h" onChange={on} />)
    const sel = host.querySelector('[aria-selected="true"]')!
    key(sel, 'ArrowRight'); expect(on).toHaveBeenLastCalledWith('1m')
    key(sel, 'ArrowLeft'); expect(on).toHaveBeenLastCalledWith('24h')
    key(sel, 'Home'); expect(on).toHaveBeenLastCalledWith('24h')
    key(sel, 'End'); expect(on).toHaveBeenLastCalledWith('10s')
    mount(<SegmentedTabs label="Zoom level" items={ITEMS} value="10s" onChange={on} />)
    key(host.querySelector('[aria-selected="true"]')!, 'ArrowRight'); expect(on).toHaveBeenLastCalledWith('24h')
  })
  it('after mount the sliding indicator is switched on and carries its measured size as custom properties', () => {
    mount(<SegmentedTabs label="Zoom level" items={ITEMS} value="1h" onChange={() => {}} />)
    const rail = host.querySelector('[role="tablist"]') as HTMLElement
    expect(rail.dataset.indicator).toBe('on')
    expect(rail.style.getPropertyValue('--v8-tab-w')).toMatch(/px$/)
    expect(rail.style.getPropertyValue('--v8-tab-x')).toMatch(/px$/)
  })
  it('links each tab to the panel it controls when a panel id is given', () => {
    const h = renderToStaticMarkup(<SegmentedTabs label="Zoom level" items={ITEMS} value="1h" onChange={() => {}} controls="inspector-canvas" />)
    expect((h.match(/aria-controls="inspector-canvas"/g) ?? []).length).toBe(4)
  })
})

const DATA = { orderId: 'ord-demo-1', effectiveBps: '+0.76', fills: [{ price: '42,553.64' }] }

describe('ViewToggle (UI | API)', () => {
  it('starts on the screen and lists both views', () => {
    const h = renderToStaticMarkup(<ViewToggle ui={<p>screen</p>} data={DATA} endpoint="GET /api/audit/orders/ord-demo-1" />)
    expect(h).toContain('screen')
    expect(h).toContain('>UI<')
    expect(h).toContain('>API<')
    expect(h).not.toContain('ord-demo-1&quot;')
  })
  it('the API view prints the same object as JSON, byte for byte, with the request line, and hides the screen', () => {
    mount(<ViewToggle ui={<p>screen</p>} data={DATA} endpoint="GET /api/audit/orders/ord-demo-1" />)
    click(host.querySelectorAll('[role="tab"]')[1])
    const pre = host.querySelector('pre')!
    expect(pre.textContent).toBe(JSON.stringify(DATA, null, 2))
    expect(host.textContent).toContain('GET /api/audit/orders/ord-demo-1')
    expect(host.textContent).not.toContain('screen')
    click(host.querySelectorAll('[role="tab"]')[0])
    expect(host.textContent).toContain('screen')
  })
})

const TABS = [{ id: 'prompt', label: 'Prompt', code: 'Connect to the FillScore MCP server.' }, { id: 'mcp', label: 'MCP', code: '{ "mcpServers": {} }' }]

describe('CodeCard', () => {
  it('shows the first tab and a copy button with a name', () => {
    const h = renderToStaticMarkup(<CodeCard label="Connect an agent" tabs={TABS} />)
    expect(h).toContain('Connect to the FillScore MCP server.')
    expect(h).toContain('aria-label="Copy code"')
    expect(h).not.toContain('mcpServers')
  })
  it('switches tab, and copies the code of the tab that is showing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mount(<CodeCard label="Connect an agent" tabs={TABS} />)
    click(host.querySelectorAll('[role="tab"]')[1])
    expect(host.querySelector('pre')!.textContent).toBe('{ "mcpServers": {} }')
    await act(async () => { (host.querySelector('[aria-label="Copy code"]') as HTMLElement).click() })
    expect(writeText).toHaveBeenCalledWith('{ "mcpServers": {} }')
    expect(host.querySelector('[role="status"]')!.textContent).toBe('Copied')
  })
  it('says so when the browser refuses the copy', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true })
    mount(<CodeCard label="Connect an agent" tabs={TABS} />)
    await act(async () => { (host.querySelector('[aria-label="Copy code"]') as HTMLElement).click() })
    expect(host.querySelector('[role="status"]')!.textContent).toBe('Copy failed. Select the text instead.')
  })
})
