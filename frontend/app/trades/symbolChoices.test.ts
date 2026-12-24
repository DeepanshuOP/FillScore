/** The symbols the Fills and Orders filters offer (order of 2026-12-24): the account's own, never a fixed list. */
import { describe, expect, it } from 'vitest'
import { symbolChoices } from './symbolChoices'

describe('symbolChoices', () => {
  it('is the account’s own symbols once each, by name, after "all"', () => {
    expect(symbolChoices(['XRPUSDT', 'ADAUSDT', 'XRPUSDT'], 'ALL')).toEqual(['ALL', 'ADAUSDT', 'XRPUSDT'])
  })
  it('keeps the symbol of the address while it is the filter, so the chip never shows a choice it does not list', () => {
    expect(symbolChoices(['ADAUSDT'], 'BTCUSDT')).toEqual(['ALL', 'ADAUSDT', 'BTCUSDT'])
  })
  it('is "all" alone until the symbols are served, or when the answer is not a list', () => {
    expect(symbolChoices(undefined, 'ALL')).toEqual(['ALL'])
    expect(symbolChoices({ symbols: 'x' }, 'ALL')).toEqual(['ALL'])
    expect(symbolChoices([1, null, ''], 'ALL')).toEqual(['ALL'])
  })
})
