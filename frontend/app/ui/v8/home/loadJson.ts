export type JsonResult =
  | { state: 'ok'; status: number; body: unknown }
  | { state: 'timeout' }
  | { state: 'error'; message: string }

/**
 * One GET with a time limit. Any answer, even a 404, is `ok` with its status: the view models of the app (`gradeView`, `costByDayView`)
 * read the status and body and say what they mean. A request that does not answer in `timeoutMs` ends as `timeout`.
 */
export async function loadJson(url: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<JsonResult> {
  const { fetchImpl = fetch, timeoutMs = 12_000 } = opts
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
  try {
    const res = await fetchImpl(url, { signal: ctl.signal })
    const body = await res.json().catch(() => null)
    return { state: 'ok', status: res.status, body }
  } catch (e) {
    if (timedOut) return { state: 'timeout' }
    return { state: 'error', message: e instanceof Error ? e.message : 'the request failed' }
  } finally {
    clearTimeout(timer)
  }
}

/** The line that appears when the wait is long (from 6 s); before that the skeleton alone is shown. */
export function stillLoadingText(elapsedMs: number): string | null {
  return elapsedMs >= 6000 ? 'Still loading. The server has not answered yet.' : null
}
