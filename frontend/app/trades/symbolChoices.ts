/**
 * The choices of a symbol filter: "all", then the account's own symbols by name. `served` is what the API sent (GET /audit/coverage `symbols`,
 * or the symbols of the served orders); anything else counts as none. The symbol the filter holds (it can come from the address) stays listed.
 */
export function symbolChoices(served: unknown, current: string): string[] {
  const own = Array.isArray(served) ? served.filter((s): s is string => typeof s === 'string' && s !== '') : []
  return ['ALL', ...[...new Set(current === 'ALL' || !current ? own : [...own, current])].sort()]
}
