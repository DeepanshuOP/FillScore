const DEMO_ALLOWLIST = new Set([
  'demo-disciplined',
  'demo-moderate',
  'demo-aggressive'
]);

/** True only for the visible demo ids; hidden demos (bybit/okx/multi) are never allowed. */
export const isAllowedDemoId = (id: string | null): id is string =>
  !!id && DEMO_ALLOWLIST.has(id);

export function resolveDashboardMode({
  urlUserId,
  accessToken,
  sample = false
}: {
  urlUserId: string | null;
  /** Kept for the callers; NOT read. A demo id remembered in the browser is not a chosen demo (live-site fixes, step 4, 2026-12-03). */
  storageUserId?: string | null;
  accessToken: string | null;
  /** `?sample=1`: a signed-in user explicitly opted into the sample dashboard. */
  sample?: boolean;
}): 'demo' | 'real' | 'redirect' {
  // A signed-in user sees their own data unless they opted into the sample view.
  if (urlUserId && DEMO_ALLOWLIST.has(urlUserId) && (!accessToken || sample)) {
    return 'demo';
  }
  if (accessToken) {
    return 'real';
  }
  // No id in the address and no session: no account. The browser's remembered demo id used to stand in here, which showed the demo banner
  // and a demo account to a visitor who had chosen neither on this visit; the page sends the visitor to /login (IA v4) instead.
  return 'redirect';
}
