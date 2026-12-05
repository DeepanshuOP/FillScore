import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Check a FillScore webhook request. Use the RAW request body (the exact bytes received), not a re-serialised copy.
 *
 *   header: the value of the `FillScore-Signature` header, "t=<unix seconds>,v1=<hex>"
 *   signed text: "<t>.<raw body>", key: the endpoint's signing secret, HMAC-SHA256, hex
 *   a request whose timestamp is more than 5 minutes from your clock is refused (replay protection)
 *
 * Express: app.post('/fillscore', express.raw({ type: 'application/json' }), (req, res) => {
 *   if (!verifyFillScoreWebhook(process.env.FILLSCORE_WEBHOOK_SECRET!, req.header('FillScore-Signature') ?? '', req.body.toString('utf8'))) return res.sendStatus(400)
 *   const event = JSON.parse(req.body.toString('utf8'))   // { id, event, createdAt, data }; the same id can arrive twice: keep the ids you have handled
 *   res.sendStatus(200)
 * })
 */
export function verifyFillScoreWebhook(secret: string, header: string, rawBody: string, nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300): boolean {
  let t: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = [part.slice(0, part.indexOf('=')).trim(), part.slice(part.indexOf('=') + 1).trim()]
    if (key === 't' && /^\d{1,12}$/.test(value) && t === null) t = Number(value)
    if (key === 'v1' && /^[0-9a-f]{64}$/.test(value)) signatures.push(value)
  }
  if (t === null || signatures.length === 0) return false
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return false
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest()
  return signatures.some((s) => timingSafeEqual(expected, Buffer.from(s, 'hex')))
}
