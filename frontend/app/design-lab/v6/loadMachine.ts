/**
 * The loading rule of design v6 (docs/design/v6/DIRECTION.md 5.3), as two pure pieces so it can be tested without a browser:
 *  - `phaseOf`: which state a card shows, from the time waited and what has come back;
 *  - `runAttempts`: up to three attempts, each given an abort signal that fires at the attempt timeout.
 * A skeleton shows at once; at 3 s the words say the server is starting; at 8 s a saved copy (labelled as saved) replaces the skeleton
 * if there is one; a live answer replaces anything; a failed run ends in "not loaded". No state reads "loading" after 3 s, and none
 * runs forever. One attempt may wait 25 s because Render's free service took 27.6 s to answer /health when asleep (measured 2026-12-17).
 */
export type Phase = 'loading' | 'waking' | 'saved-copy' | 'live' | 'not-loaded'
export type Answer = 'pending' | 'live' | 'failed'

export const WORDS_AT_MS = 3000
export const SAVED_COPY_AT_MS = 8000
export const ATTEMPT_TIMEOUT_MS = 25000
export const MAX_ATTEMPTS = 3

export function phaseOf({ elapsedMs, answer, hasSaved }: { elapsedMs: number; answer: Answer; hasSaved: boolean }): Phase {
  if (answer === 'live') return 'live'
  if (answer === 'failed') return 'not-loaded'
  if (elapsedMs < WORDS_AT_MS) return 'loading'
  if (elapsedMs < SAVED_COPY_AT_MS || !hasSaved) return 'waking'
  return 'saved-copy'
}

export type AttemptResult<T> = { ok: true; value: T; attempts: number } | { ok: false; attempts: number }

/** Runs `run` until it resolves, at most MAX_ATTEMPTS times; each call gets a signal aborted after ATTEMPT_TIMEOUT_MS. `cancel` stops everything. */
export async function runAttempts<T>(run: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<AttemptResult<T>> {
  let attempts = 0
  while (attempts < MAX_ATTEMPTS) {
    if (cancel?.aborted) return { ok: false, attempts }
    attempts += 1
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), ATTEMPT_TIMEOUT_MS)
    const onCancel = () => ctl.abort()
    cancel?.addEventListener('abort', onCancel)
    try {
      const value = await run(ctl.signal)
      return { ok: true, value, attempts }
    } catch {
      // try again unless the caller has cancelled
    } finally {
      clearTimeout(timer)
      cancel?.removeEventListener('abort', onCancel)
    }
  }
  return { ok: false, attempts }
}
