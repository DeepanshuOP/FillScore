// @vitest-environment jsdom
/** F01 B4: Home's Ask card has a second tab, "Ask the method". The first tab (the account's own executions) stays the default and unchanged. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AskHome } from './AskHome'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot> | null = null
let host: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null })

function mount(el: React.ReactElement) {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => { root!.render(el) })
}

describe('Home Ask card tabs', () => {
  it('shows the own-executions tab first and switches to the method tab', () => {
    mount(<AskHome mode="live" mlBaseUrl="http://ml.test" accessToken="tok" scope="" />)
    const own = host!.querySelector('[data-testid="ask-tab-own"]') as HTMLButtonElement
    const method = host!.querySelector('[data-testid="ask-tab-method"]') as HTMLButtonElement
    expect(own.getAttribute('aria-selected')).toBe('true')
    expect(host!.querySelector('[data-testid="ask-panel"]')).not.toBeNull()          // the existing panel is there by default
    expect(host!.querySelector('[data-testid="ask-method-home"]')).toBeNull()         // and the method panel is not rendered yet
    act(() => { method.click() })
    expect(method.getAttribute('aria-selected')).toBe('true')
    expect(host!.querySelector('[data-testid="ask-method-home"]')).not.toBeNull()
    expect((host!.querySelector('#ask-panel-own') as HTMLElement).hidden).toBe(true)
  })

  it('has a third tab, "Find orders", that renders the plan box only when opened', () => {
    mount(<AskHome mode="live" mlBaseUrl="http://ml.test" accessToken="tok" scope="" />)
    expect(host!.querySelector('[data-testid="find-orders-home"]')).toBeNull()
    act(() => { (host!.querySelector('[data-testid="ask-tab-find"]') as HTMLButtonElement).click() })
    expect(host!.querySelector('[data-testid="find-orders-home"]')).not.toBeNull()
    expect((host!.querySelector('#ask-panel-own') as HTMLElement).hidden).toBe(true)
  })

  // the recorded answer "Which orders cost the most?" names three orders (app/lib/ask/ask-recorded-claims-1.1.0.json)
  it('an answer that names orders opens their receipts; one that names none offers nothing', async () => {
    const opened: string[] = []
    mount(<AskHome mode="demo" demoId="demo-moderate" signedIn={false} scope="" onOpenOrder={(id) => opened.push(id)} />)
    await vi.waitFor(() => { if (!host!.querySelector('[data-testid="ask-chip"]')) throw new Error('not loaded') })
    const chip = (q: string) => [...host!.querySelectorAll<HTMLButtonElement>('[data-testid="ask-chip"]')].find((b) => b.textContent === q)!
    act(() => { chip('Which orders cost the most?').click() })
    const receipts = [...host!.querySelectorAll<HTMLButtonElement>('[data-testid="ask-receipts"] button')]
    expect(receipts.map((b) => b.textContent)).toEqual(['ord-moderate-BTCUSDT-319184', 'ord-moderate-BTCUSDT-350407', 'ord-moderate-ETHUSDT-687601'])
    act(() => { receipts[2].click() })
    expect(opened).toEqual(['ord-moderate-ETHUSDT-687601'])
    act(() => { chip('What did my orders cost in total?').click() })
    expect(host!.querySelector('[data-testid="ask-receipts"]')).toBeNull()
  })

  it('offers the method tab to a demo account too, which reads the public documents only', () => {
    mount(<AskHome mode="demo" demoId="demo-moderate" signedIn={false} scope="" />)
    act(() => { (host!.querySelector('[data-testid="ask-tab-method"]') as HTMLButtonElement).click() })
    expect(host!.querySelector('[data-testid="ask-method-home"]')).not.toBeNull()
  })
})
