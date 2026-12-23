import { withParams } from './ordersTable'

/** The addresses two cards of Home and Costs read. The server asks for the same ones ahead of the browser (demoInitial.ts), so they live in one place. */
export const COSTLIEST = 5
export const costByDayPath = (query: string) => withParams('/audit/cost-by-day', query)
/** Ranked by the server (`sort=cost`), so the browser never downloads every order to show five. */
export const costliestPath = (query: string) => withParams('/audit/orders-ledger', query, { sort: 'cost', limit: String(COSTLIEST) })
