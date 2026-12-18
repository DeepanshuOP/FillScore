export class TileError extends Error {
  constructor(public kind: 'timeout' | 'http' | 'network', message: string, public status?: number) { super(message) }
}

/** Fetches one tile with a time limit. A slow answer, a bad status and a network failure are three plain errors the page words differently. */
export async function loadTile(url: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<ArrayBuffer> {
  const { fetchImpl = fetch, timeoutMs = 10_000 } = opts
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
  try {
    const res = await fetchImpl(url, { signal: ctl.signal })
    if (!res.ok) throw new TileError('http', `the server answered ${res.status}`, res.status)
    return await res.arrayBuffer()
  } catch (e) {
    if (e instanceof TileError) throw e
    if (timedOut) throw new TileError('timeout', `no answer in ${timeoutMs / 1000} s`)
    throw new TileError('network', e instanceof Error ? e.message : 'the request failed')
  } finally {
    clearTimeout(timer)
  }
}
