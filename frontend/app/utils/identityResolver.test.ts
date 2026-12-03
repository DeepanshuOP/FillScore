import { describe, it, expect } from 'vitest';
import { resolveIdentityState } from './identityResolver';

describe('resolveIdentityState', () => {
  it('should return real mode state and clear storage for authenticated users', () => {
    const result = resolveIdentityState(null, 'demo-disciplined', 'valid-token');
    expect(result).toEqual({
      mode: 'real',
      effectiveUserId: null,
      shouldClearStorage: true,
      shouldSetStorage: false
    });
  });

  it('should return demo mode state and set storage for valid URL param', () => {
    const result = resolveIdentityState('demo-disciplined', null, null);
    expect(result).toEqual({
      mode: 'demo',
      effectiveUserId: 'demo-disciplined',
      shouldClearStorage: false,
      shouldSetStorage: true
    });
  });

  // Changed on purpose (live-site fixes, step 4, 2026-12-03): a remembered demo id used to become the effective demo ("valid storage param ->
  // demo, set storage"). A visitor with no id in the address and no session now has no account: redirect, nothing read from storage, nothing set.
  it('a remembered demo id alone is no account: redirect, nothing persisted', () => {
    const result = resolveIdentityState(null, 'demo-disciplined', null);
    expect(result).toEqual({
      mode: 'redirect',
      effectiveUserId: null,
      shouldClearStorage: false,
      shouldSetStorage: false
    });
  });

  it('should return redirect mode state with default fallback if no identity is provided', () => {
    const result = resolveIdentityState(null, null, null);
    expect(result).toEqual({
      mode: 'redirect',
      effectiveUserId: null,
      shouldClearStorage: false,
      shouldSetStorage: false
    });
  });

  // Changed on purpose (step 4): it expected the remembered visible id to stand in for a hidden id in the address. The hidden id still never
  // becomes effective; the remembered one no longer stands in for it either (redirect).
  it('M3: url hidden + storage visible -> redirect; the hidden id is never effective and the stored one does not replace it', () => {
    const r = resolveIdentityState('demo-multi', 'demo-disciplined', null);
    expect(r.mode).toBe('redirect');
    expect(r.effectiveUserId).toBeNull();
    expect(r.shouldSetStorage).toBe(false);
  });

  it.each(['demo-bybit', 'demo-okx', 'demo-multi'])('M3: %s in url and storage -> redirect, nothing persisted', (id) => {
    expect(resolveIdentityState(id, id, null)).toEqual({
      mode: 'redirect', effectiveUserId: null, shouldClearStorage: false, shouldSetStorage: false,
    });
  });

  it('should return redirect mode state for invalid URL param', () => {
    const result = resolveIdentityState('invalid-user', null, null);
    expect(result).toEqual({
      mode: 'redirect',
      effectiveUserId: null,
      shouldClearStorage: false,
      shouldSetStorage: false
    });
  });
});
