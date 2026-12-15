/**
 * Last line of defence for a promise rejection nobody caught (audit 2026-12, F-02). Node 15 and later end the process on one; this
 * instance serves many accounts, so the rejection is logged by NAME only (a whole error can carry a connection string or a request body)
 * and the process keeps running. Routes still catch their own errors: this handler only covers a missed one.
 */
const onUnhandledRejection = (reason: unknown): void => {
    console.error('[process] unhandled rejection', reason instanceof Error ? reason.name : 'non-error');
};

export function installProcessHandlers(): void {
    process.removeListener('unhandledRejection', onUnhandledRejection);
    process.on('unhandledRejection', onUnhandledRejection);
}

export function uninstallProcessHandlers(): void {
    process.removeListener('unhandledRejection', onUnhandledRejection);
}
