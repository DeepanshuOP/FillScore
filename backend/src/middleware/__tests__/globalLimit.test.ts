import request from 'supertest'
import { describe, it, expect } from 'vitest'
import express from 'express'
import { resolveGlobalMax, createGlobalLimiter } from '../security'

/**
 * Why this exists: one IP (127.0.0.1) sends every request of a full e2e run, and with the server features 2 pages (checklist, usage, status,
 * views) the run passes 600 requests in 15 minutes, so late specs got 429 "Too many requests" and never saw their page. The e2e backend raises
 * the ceiling with GLOBAL_LIMIT_MAX, as it does for AUDIT_READ_LIMIT_MAX. Production leaves it unset, so its ceiling must stay exactly 600.
 */
describe('global limiter ceiling', () => {
  it('is 600 when the variable is not set (production)', () => {
    expect(resolveGlobalMax({})).toBe(600)
    expect(resolveGlobalMax({ GLOBAL_LIMIT_MAX: undefined })).toBe(600)
  })

  it('uses a positive whole number, trimmed', () => {
    expect(resolveGlobalMax({ GLOBAL_LIMIT_MAX: '20000' })).toBe(20000)
    expect(resolveGlobalMax({ GLOBAL_LIMIT_MAX: ' 20000 ' })).toBe(20000)
    expect(resolveGlobalMax({ GLOBAL_LIMIT_MAX: '1' })).toBe(1)
  })

  it('falls back to 600 for anything else (fail closed: a bad value never removes the limit)', () => {
    for (const bad of ['', ' ', '0', '-5', '1.5', 'abc', '1e9', '0x10', 'Infinity', '1000000', '20 000']) {
      expect(resolveGlobalMax({ GLOBAL_LIMIT_MAX: bad }), JSON.stringify(bad)).toBe(600)
    }
  })

  it('a limiter built from a ceiling of 2 answers the 3rd request with 429 RATE_LIMIT', async () => {
    const app = express()
    app.use(createGlobalLimiter({ GLOBAL_LIMIT_MAX: '2' }))
    app.get('/r', (_req, res) => { res.json({ ok: true }) })
    expect((await request(app).get('/r')).status).toBe(200)  // 1 of 2
    expect((await request(app).get('/r')).status).toBe(200)  // 2 of 2
    const third = await request(app).get('/r')               // 3rd is over the ceiling
    expect(third.status).toBe(429)
    expect(third.body.code).toBe('RATE_LIMIT')
  })
})
