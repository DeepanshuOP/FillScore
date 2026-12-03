import request from 'supertest'
import { describe, it, expect } from 'vitest'
import express from 'express'
import { resolveAuthMax, createAuthLimiter, authLimiter } from '../security'

/**
 * Why this exists: the full e2e suite signs up and logs in more than 15 times from one IP (127.0.0.1) inside the limiter's 15 minutes
 * (server features 2 added two sign-ups), so late specs got 429 and never saw the signed-in page. The e2e backend raises the ceiling with
 * AUTH_LIMIT_MAX, as it does for AUDIT_READ_LIMIT_MAX. Production leaves it unset, so its ceiling must stay exactly 15.
 */
describe('auth limiter ceiling', () => {
  it('is 15 when the variable is not set (production)', () => {
    expect(resolveAuthMax({})).toBe(15)
    expect(resolveAuthMax({ AUTH_LIMIT_MAX: undefined })).toBe(15)
  })

  it('uses a positive whole number, trimmed', () => {
    expect(resolveAuthMax({ AUTH_LIMIT_MAX: '500' })).toBe(500)
    expect(resolveAuthMax({ AUTH_LIMIT_MAX: ' 500 ' })).toBe(500)
    expect(resolveAuthMax({ AUTH_LIMIT_MAX: '1' })).toBe(1)
  })

  it('falls back to 15 for anything else (fail closed: a bad value never removes the limit)', () => {
    for (const bad of ['', ' ', '0', '-5', '1.5', 'abc', '1e9', '0x10', 'Infinity', '1000000', '5 00']) {
      expect(resolveAuthMax({ AUTH_LIMIT_MAX: bad }), JSON.stringify(bad)).toBe(15)
    }
  })

  it('a limiter built from a ceiling of 2 answers the 3rd request with 429 RATE_LIMIT, and the default one exists', async () => {
    const app = express()
    app.post('/a', createAuthLimiter({ AUTH_LIMIT_MAX: '2' }), (_req, res) => { res.json({ ok: true }) })
    expect((await request(app).post('/a')).status).toBe(200)  // 1 of 2
    expect((await request(app).post('/a')).status).toBe(200)  // 2 of 2
    const third = await request(app).post('/a')               // 3rd is over the ceiling
    expect(third.status).toBe(429)
    expect(third.body.code).toBe('RATE_LIMIT')
    expect(typeof authLimiter).toBe('function')
  })
})
