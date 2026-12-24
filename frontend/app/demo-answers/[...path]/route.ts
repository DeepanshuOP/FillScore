import { demoAnswer, storedAnswersOn } from '../../lib/demo/store'
import { serverApiBase } from '../../lib/serverApiBase'

/**
 * The browser's demo reads (`/api/audit/...?userId=demo-...`, sent here by next.config.mjs): the stored answer when there is one, else the
 * API's. Only a demo address without a login is ever sent here, and nothing of the caller's is passed on but the address and, for a change
 * (which the API refuses on a demo account), the body.
 */
async function askApi(request: Request, address: string): Promise<Response> {
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text()
  try {
    const r = await fetch(`${serverApiBase()}${address}`, { method: request.method, body, cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json' } })
    const headers = new Headers({ 'Cache-Control': 'no-store' })
    for (const name of ['content-type', 'content-disposition', 'retry-after']) { const v = r.headers.get(name); if (v) headers.set(name, v) }
    return new Response(r.body, { status: r.status, headers })
  } catch {
    return Response.json({ error: 'api_unreachable' }, { status: 502 })
  }
}

type Params = { params: Promise<{ path: string[] }> }
const addressOf = async (request: Request, { params }: Params) => `/${(await params).path.map(encodeURIComponent).join('/')}${new URL(request.url).search}`

export async function GET(request: Request, ctx: Params) {
  const address = await addressOf(request, ctx)
  const found = storedAnswersOn() ? demoAnswer(address) : null
  if (!found) return askApi(request, address)
  // kept at the edge until the next deployment, which clears it; a browser asks again after five minutes
  const headers = { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' }
  if (found.kind === 'json') return Response.json(found.body, { headers })
  const { type, name, base64 } = found.file
  return new Response(new Uint8Array(Buffer.from(base64, 'base64')), { headers: { ...headers, 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"` } })
}

const change = async (request: Request, ctx: Params) => askApi(request, await addressOf(request, ctx))
export { change as PATCH, change as POST, change as DELETE }
