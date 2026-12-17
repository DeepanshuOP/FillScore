import { describe, expect, it, vi } from 'vitest'
import { ATTEMPT_TIMEOUT_MS, MAX_ATTEMPTS, SAVED_COPY_AT_MS, WORDS_AT_MS, phaseOf, runAttempts } from './loadMachine'

/**
 * docs/design/v6/DIRECTION.md 5.3: a skeleton at once, words at 3 s, a saved copy at 8 s, and an end. Hand values: the limits are the
 * ones the spec prints (3,000 ms and 8,000 ms); one attempt may wait 25 s because Render's free service took 27.6 s to answer /health
 * when it was asleep (measured 2026-12-17), so the first attempt gives up just before the wake and the second one is answered.
 */
describe('phaseOf', () => {
  it('prints the spec limits', () => {
    expect([WORDS_AT_MS, SAVED_COPY_AT_MS, ATTEMPT_TIMEOUT_MS, MAX_ATTEMPTS]).toEqual([3000, 8000, 25000, 3])
  })
  it('loading until 3 s, then waking until 8 s', () => {
    expect(phaseOf({ elapsedMs: 0, answer: 'pending', hasSaved: true })).toBe('loading')
    expect(phaseOf({ elapsedMs: 2999, answer: 'pending', hasSaved: true })).toBe('loading')
    expect(phaseOf({ elapsedMs: 3000, answer: 'pending', hasSaved: true })).toBe('waking')
    expect(phaseOf({ elapsedMs: 7999, answer: 'pending', hasSaved: true })).toBe('waking')
  })
  it('the saved copy appears at 8 s and only when there is one', () => {
    expect(phaseOf({ elapsedMs: 8000, answer: 'pending', hasSaved: true })).toBe('saved-copy')
    expect(phaseOf({ elapsedMs: 60000, answer: 'pending', hasSaved: true })).toBe('saved-copy')
    expect(phaseOf({ elapsedMs: 8000, answer: 'pending', hasSaved: false })).toBe('waking')
  })
  it('a live answer wins at any time; a failed one ends in not-loaded', () => {
    expect(phaseOf({ elapsedMs: 100, answer: 'live', hasSaved: true })).toBe('live')
    expect(phaseOf({ elapsedMs: 12000, answer: 'live', hasSaved: true })).toBe('live')
    expect(phaseOf({ elapsedMs: 80000, answer: 'failed', hasSaved: true })).toBe('not-loaded')
    expect(phaseOf({ elapsedMs: 2000, answer: 'failed', hasSaved: false })).toBe('not-loaded')
  })
  it('the word LOADING never describes a state after 3 s', () => {
    for (const ms of [3000, 5000, 8000, 30000, 70000]) expect(phaseOf({ elapsedMs: ms, answer: 'pending', hasSaved: false })).not.toBe('loading')
  })
})

describe('runAttempts', () => {
  it('returns the first answer and stops', async () => {
    const run = vi.fn().mockResolvedValue('ok')
    expect(await runAttempts(run)).toEqual({ ok: true, value: 'ok', attempts: 1 })
    expect(run).toHaveBeenCalledTimes(1)
  })
  it('retries after a failure: fails twice, answers on the third attempt', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('a')).mockRejectedValueOnce(new Error('b')).mockResolvedValue('late')
    expect(await runAttempts(run)).toEqual({ ok: true, value: 'late', attempts: 3 })
  })
  it('gives up after three attempts, never a fourth', async () => {
    const run = vi.fn().mockRejectedValue(new Error('down'))
    expect(await runAttempts(run)).toEqual({ ok: false, attempts: 3 })
    expect(run).toHaveBeenCalledTimes(3)
  })
  it('gives each attempt an abort signal that fires at the attempt timeout', async () => {
    vi.useFakeTimers()
    const seen: AbortSignal[] = []
    const run = (signal: AbortSignal) => { seen.push(signal); return new Promise<string>((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))) }
    const p = runAttempts(run)
    await vi.advanceTimersByTimeAsync(ATTEMPT_TIMEOUT_MS - 1)
    expect(seen[0].aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(seen[0].aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(ATTEMPT_TIMEOUT_MS * 2)
    expect(await p).toEqual({ ok: false, attempts: 3 })
    vi.useRealTimers()
  })
  it('stops at once when the caller cancels', async () => {
    const ctl = new AbortController()
    const run = vi.fn().mockImplementation(async () => { ctl.abort(); throw new Error('x') })
    const r = await runAttempts(run, ctl.signal)
    expect(r.ok).toBe(false)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
