/**
 * Start working a freshly enqueued job without waiting for the next poll. The handlers are imported lazily because they import the sync
 * pipeline, which enqueues through this module. Never rejects; the long-running loop (index.ts) still picks up retries and crashed jobs.
 */
export function kickWorker(): void {
    if (process.env.JOBS_KICK === 'off') return;      // tests that run the worker by hand set this, so a background kick cannot take their job
    import('./handlers')
        .then(h => h.runOnceWithHandlers())
        .catch(e => console.error('[jobs] kick failed:', (e as Error)?.name));
}
