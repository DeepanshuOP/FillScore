// @vitest-environment jsdom
/**
 * One request behind one card (app polish, 2026-12-23). Home's "Costliest orders" kept its grey bars for as long as its request was
 * unanswered: it had no time limit, and an error had no way back. `useServed` gives every such card four behaviours: the server's first
 * answer without a request, a time limit, "Try again", and a late answer that still lands.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SERVED_TIMEOUT_MS, useServed, type Json } from './useServed'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: ReturnType<typeof createRoot> | null = null
let host: HTMLDivElement
beforeEach(() => { vi.useFakeTimers(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root?.unmount()); host.remove(); vi.useRealTimers() })

function Probe({ request, path, initial }: { request: (p: string) => Promise<Json>; path: string; initial?: unknown }) {
  const [s, retry] = useServed(request, path, initial)
  return <button onClick={retry}>{s.state === 'ready' ? JSON.stringify(s.body) : s.state}</button>
}
const show = async (el: React.ReactElement) => { await act(async () => { root!.render(el) }) }
const text = () => host.textContent

describe('useServed', () => {
  it('loads, then shows the served body', async () => {
    const request = vi.fn(async () => ({ status: 200, body: { n: 1 } }))
    await show(<Probe request={request} path="/a" />)
    expect(text()).toBe('{"n":1}')
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('shows the first answer the server sent with the page and asks for nothing', async () => {
    const request = vi.fn(async () => ({ status: 200, body: { n: 2 } }))
    await show(<Probe request={request} path="/a" initial={{ n: 1 }} />)
    expect(text()).toBe('{"n":1}')
    expect(request).not.toHaveBeenCalled()
    // the period changes, so the path does: the first answer was for the other path
    await show(<Probe request={request} path="/a?from=x" initial={{ n: 1 }} />)
    expect(text()).toBe('{"n":2}')
    // and back: the answer that belongs to this path, never the other period's
    await show(<Probe request={request} path="/a" initial={{ n: 1 }} />)
    expect(text()).toBe('{"n":1}')
  })
  it('a refused or failed request is an error, and Try again asks once more', async () => {
    const request = vi.fn<(p: string) => Promise<Json>>().mockResolvedValueOnce({ status: 500, body: null }).mockResolvedValueOnce({ status: 200, body: 'ok' })
    await show(<Probe request={request} path="/a" />)
    expect(text()).toBe('error')
    await act(async () => { host.querySelector('button')!.click() })
    expect(text()).toBe('"ok"')
  })
  it('a request with no answer becomes an error at the time limit, and a late answer still lands', async () => {
    let answer: (v: Json) => void = () => {}
    const request = () => new Promise<Json>((r) => { answer = r })
    await show(<Probe request={request} path="/a" />)
    expect(text()).toBe('loading')
    await act(async () => { vi.advanceTimersByTime(SERVED_TIMEOUT_MS) })
    expect(text()).toBe('error')
    await act(async () => { answer({ status: 200, body: 'late' }) })
    expect(text()).toBe('"late"')
  })
  it('never shows an answer under a path it was not asked for', async () => {
    const answers: Record<string, (v: Json) => void> = {}
    const request = (p: string) => new Promise<Json>((r) => { answers[p] = r })
    await show(<Probe request={request} path="/jan" />)
    await show(<Probe request={request} path="/feb" />)
    await act(async () => { answers['/jan']({ status: 200, body: 'jan' }) })
    expect(text()).toBe('loading')
    await act(async () => { answers['/feb']({ status: 200, body: 'feb' }) })
    expect(text()).toBe('"feb"')
  })
})
