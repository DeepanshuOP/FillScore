import { describe, expect, it } from 'vitest'
import { loadJson, stillLoadingText } from './loadJson'

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('loadJson: one request with a time limit, three plain outcomes', () => {
  it('a 200 answers ok with its status and its parsed body', async () => {
    const r = await loadJson('/api/x', { fetchImpl: reply(200, { a: 1 }) as unknown as typeof fetch })
    expect(r).toEqual({ state: 'ok', status: 200, body: { a: 1 } })
  })
  it('a 404 is still an answer (the v2 grade of a demo says "not available" that way): ok with status 404', async () => {
    const r = await loadJson('/api/x', { fetchImpl: reply(404, { error: 'v2_not_available_for_demo' }) as unknown as typeof fetch })
    expect(r).toEqual({ state: 'ok', status: 404, body: { error: 'v2_not_available_for_demo' } })
  })
  it('a body that is not JSON is ok with a null body, never a crash', async () => {
    const r = await loadJson('/api/x', { fetchImpl: (async () => new Response('<html>', { status: 503 })) as unknown as typeof fetch })
    expect(r).toEqual({ state: 'ok', status: 503, body: null })
  })
  it('a request that never answers ends as timeout after the limit (30 ms here)', async () => {
    const never = ((_u: string, init?: RequestInit) => new Promise((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))) })) as unknown as typeof fetch
    const t0 = Date.now()
    const r = await loadJson('/api/x', { fetchImpl: never, timeoutMs: 30 })
    expect(r).toEqual({ state: 'timeout' })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(25)
  })
  it('a refused connection is an error with a plain message', async () => {
    const r = await loadJson('/api/x', { fetchImpl: (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch })
    expect(r).toEqual({ state: 'error', message: 'Failed to fetch' })
  })
})

describe('stillLoadingText', () => {
  it('says nothing in the first 5 999 ms and names the wait from 6 000 ms', () => {
    expect(stillLoadingText(0)).toBeNull()
    expect(stillLoadingText(5999)).toBeNull()
    expect(stillLoadingText(6000)).toBe('Still loading. The server has not answered yet.')
  })
})
