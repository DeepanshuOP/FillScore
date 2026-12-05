import { authFetch } from './authFetch'
import { apiBase } from './apiBase'

/**
 * Webhooks (order of 2026-12-05, C2): the calls behind Settings > Webhooks and the words for what the server reports. They send the signed-in
 * user's login token. The signing secret is returned once, by createWebhook, and is never stored by the page. Nothing here computes a number:
 * times, statuses and durations are shown as the server stored them.
 */
type Auth = { accessToken: string | null; refreshAccessToken: () => Promise<string | null> }
type FetchFn = typeof fetch

export const WEBHOOK_EVENT_LABELS: Record<string, string> = {
  'sync.completed': 'A sync finished',
  'audit.ready': 'An AI review finished',
  'webhook.test': 'Test event',
}

export interface WebhookEndpointView { id: string; url: string; events: string[]; createdAt: string }
export interface Attempt { at: string; status: number | null; ms: number; error: string | null }
export interface Delivery { id: string; endpointId: string; event: string; state: 'pending' | 'delivered' | 'failed'; createdAt: string; attempts: Attempt[] }

const ERROR_WORDS: Record<string, string> = {
  timeout: 'timed out',
  blocked_address: 'address not allowed',
  connection_error: 'could not connect',
  dns_error: 'name did not resolve',
  tls_error: 'certificate error',
  endpoint_deleted: 'endpoint removed',
}

/** "2026-12-05 10:01:02 UTC  HTTP 500  120 ms": one attempt, as stored. */
export function attemptLine(a: Attempt): string {
  const what = a.status !== null ? `HTTP ${a.status}` : a.error ? (ERROR_WORDS[a.error] ?? `error: ${a.error}`) : 'no answer'
  return `${a.at.slice(0, 10)} ${a.at.slice(11, 19)} UTC  ${what}  ${a.ms} ms`
}

export function deliverySummary(d: Delivery): string {
  const n = d.attempts.length
  const times = `${n} attempt${n === 1 ? '' : 's'}`
  if (d.state === 'delivered') return `Delivered after ${times}`
  if (d.state === 'failed') return `Failed after ${times}`
  return n === 0 ? 'Queued' : `Waiting to retry after ${times}`
}

const URL_PROBLEMS: Record<string, string> = {
  invalid_url: 'The address is not a valid web address.',
  url_too_long: 'The address is longer than 2048 characters.',
  not_https: 'The address must start with https://.',
  credentials_in_url: 'The address must not contain a user name or password.',
  address_not_allowed: 'The address points to a private or local network address, which FillScore does not call.',
  unresolvable_host: 'The address could not be resolved. Check the host name.',
}
export const urlProblem = (reason: string | undefined): string => (reason && URL_PROBLEMS[reason]) || 'The address was refused.'

async function errorOf(res: Response): Promise<{ error: string; reason?: string }> {
  try {
    const d = await res.json()
    return { error: typeof d?.error === 'string' ? d.error : `http_${res.status}`, reason: typeof d?.reason === 'string' ? d.reason : undefined }
  } catch {
    return { error: `http_${res.status}` }
  }
}

export type ListResult = { ok: true; endpoints: WebhookEndpointView[]; events: string[]; limit: number } | { ok: false; error: string }
export async function listWebhooks(auth: Auth, fetchFn?: FetchFn): Promise<ListResult> {
  const res = await authFetch(`${apiBase()}/webhooks`, {}, auth, fetchFn)
  if (!res.ok) return { ok: false, error: (await errorOf(res)).error }
  const d = await res.json()
  return { ok: true, endpoints: d.endpoints, events: d.events, limit: d.limit }
}

export type CreateResult = ({ ok: true; secret: string } & WebhookEndpointView) | { ok: false; error: string; reason?: string }
export async function createWebhook(input: { url: string; events: string[] }, auth: Auth, fetchFn?: FetchFn): Promise<CreateResult> {
  const res = await authFetch(`${apiBase()}/webhooks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }, auth, fetchFn)
  if (!res.ok) { const e = await errorOf(res); return { ok: false, error: e.error, reason: e.reason } }
  return { ok: true, ...(await res.json()) }
}

export async function deleteWebhook(id: string, auth: Auth, fetchFn?: FetchFn): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await authFetch(`${apiBase()}/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' }, auth, fetchFn)
  return res.ok ? { ok: true } : { ok: false, error: (await errorOf(res)).error }
}

export async function sendTestEvent(id: string, auth: Auth, fetchFn?: FetchFn): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await authFetch(`${apiBase()}/webhooks/${encodeURIComponent(id)}/test`, { method: 'POST' }, auth, fetchFn)
  return res.ok ? { ok: true } : { ok: false, error: (await errorOf(res)).error }
}

export async function listDeliveries(auth: Auth, fetchFn?: FetchFn): Promise<{ ok: true; deliveries: Delivery[] } | { ok: false; error: string }> {
  const res = await authFetch(`${apiBase()}/webhooks/deliveries`, {}, auth, fetchFn)
  if (!res.ok) return { ok: false, error: (await errorOf(res)).error }
  return { ok: true, deliveries: (await res.json()).deliveries }
}
