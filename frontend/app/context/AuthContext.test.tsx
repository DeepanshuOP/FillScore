// @vitest-environment jsdom
/**
 * Orders of 2026-12-03, step 3 (console). A visitor with no session cookie gets 204 from the silent refresh (the backend's answer for "no cookie at all").
 * The provider must read that as "signed out": no token, no `/auth/me` call, loading ends, and nothing is logged. (A 401, a bad cookie, reads the same way.)
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe() {
  const { accessToken, isLoading } = useAuth()
  return <p data-testid="p">{isLoading ? 'loading' : accessToken ? `token:${accessToken}` : 'signed-out'}</p>
}

async function mount(fetchImpl: (url: string) => Promise<Response>) {
  const calls: string[] = []
  vi.stubGlobal('fetch', (url: string) => { calls.push(String(url)); return fetchImpl(String(url)) })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(<AuthProvider><Probe /></AuthProvider>) })
  await act(async () => { await Promise.resolve() })
  return { text: host.textContent, calls, unmount: () => act(() => root.unmount()) }
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('AuthProvider silent refresh', () => {
  it('204 (no session cookie): signed out, no /auth/me call, nothing logged', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const r = await mount(async () => new Response(null, { status: 204 }))
    expect(r.text).toBe('signed-out')
    expect(r.calls).toHaveLength(1)
    expect(r.calls[0]).toContain('/auth/refresh')
    expect(err).not.toHaveBeenCalled()
    r.unmount()
  })

  it('401 (a bad cookie): signed out, nothing logged', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const r = await mount(async () => new Response(JSON.stringify({ error: 'x' }), { status: 401 }))
    expect(r.text).toBe('signed-out')
    expect(err).not.toHaveBeenCalled()
    r.unmount()
  })

  // v8.1 item 1. The silent refresh runs on every page, the design-lab pages included. When the API cannot be reached at all (not started,
  // refused, offline) fetch rejects; the page is simply signed out. The old code called console.error there, and the Next.js dev
  // overlay showed "1 Issue" on /design-lab/v8/home and /app at 390 and 1440 whenever the API was down.
  it('the API cannot be reached (fetch rejects): signed out, loading ends, nothing logged', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const r = await mount(async () => { throw new TypeError('Failed to fetch') })
    expect(r.text).toBe('signed-out')
    expect(r.calls).toHaveLength(1)
    expect(err).not.toHaveBeenCalled()
    r.unmount()
  })

  it('200 with a token: signed in, and /auth/me is read once', async () => {
    const r = await mount(async (url) => url.includes('/auth/refresh')
      ? new Response(JSON.stringify({ accessToken: 'abc' }), { status: 200 })
      : new Response(JSON.stringify({ userId: 'u1' }), { status: 200 }))
    expect(r.text).toBe('token:abc')
    expect(r.calls.filter((c) => c.includes('/auth/me'))).toHaveLength(1)
    r.unmount()
  })
})
