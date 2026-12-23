/**
 * Whose orders a sentence is about (app polish, 2026-12-23; invariant I5). "Your" is said only to a signed-in account about its own data.
 * A demo account's trader is synthetic and the reader is not that trader, so its copy names the trader instead.
 */
export interface Voice { orders: string; Orders: string; fills: string; Fills: string; fill: string }
const OWN: Voice = { orders: 'your orders', Orders: 'Your orders', fills: 'your fills', Fills: 'Your fills', fill: 'Your fill' }
const DEMO: Voice = { orders: 'the synthetic trader’s orders', Orders: 'The synthetic trader’s orders', fills: 'the synthetic trader’s fills', Fills: 'The synthetic trader’s fills', fill: 'Trader’s fill' }

export const voice = (isDemo: boolean): Voice => (isDemo ? DEMO : OWN)
