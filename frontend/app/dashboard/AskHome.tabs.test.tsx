// @vitest-environment jsdom
/** F01 B4: Home's Ask card has a second tab, "Ask the method". The first tab (the account's own executions) stays the default and unchanged. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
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

  it('offers the method tab to a demo account too, which reads the public documents only', () => {
    mount(<AskHome mode="demo" demoId="demo-moderate" signedIn={false} scope="" />)
    act(() => { (host!.querySelector('[data-testid="ask-tab-method"]') as HTMLButtonElement).click() })
    expect(host!.querySelector('[data-testid="ask-method-home"]')).not.toBeNull()
  })
})
