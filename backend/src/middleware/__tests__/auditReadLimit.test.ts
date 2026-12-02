import request from 'supertest'
import { describe, it, expect } from 'vitest'
import express from 'express'
import { resolveAuditReadMax, createAuditReadLimiter, auditReadLimiter } from '../security'

/**
 * Why this exists: the full e2e suite sends more than 300 reads to /api/audit from one IP (127.0.0.1) inside the limiter's
 * 15 minutes, so CI's server-side demo fetch got 429 and the page shipped `"initial":null`. The e2e backend raises the
 * ceiling with AUDIT_READ_LIMIT_MAX. Production leaves it unset, so its ceiling must stay exactly 300.
 */
describe('audit read limiter ceiling', () => {
  it('is 300 when the variable is not set (production)', () => {
    expect(resolveAuditReadMax({})).toBe(300)
    expect(resolveAuditReadMax({ AUDIT_READ_LIMIT_MAX: undefined })).toBe(300)
  })

  it('uses a positive whole number, trimmed', () => {
    expect(resolveAuditReadMax({ AUDIT_READ_LIMIT_MAX: '3000' })).toBe(3000)
    expect(resolveAuditReadMax({ AUDIT_READ_LIMIT_MAX: ' 3000 ' })).toBe(3000)
    expect(resolveAuditReadMax({ AUDIT_READ_LIMIT_MAX: '1' })).toBe(1)
  })

  it('falls back to 300 for anything else (fail closed: a bad value never removes the limit)', () => {
    for (const bad of ['', ' ', '0', '-5', '1.5', 'abc', '1e9', '0x10', 'Infinity', '1000000', '30 00']) {
      expect(resolveAuditReadMax({ AUDIT_READ_LIMIT_MAX: bad }), JSON.stringify(bad)).toBe(300)
    }
  })

  it('the limiter built from a ceiling of 2 answers the 3rd request with 429 RATE_LIMIT, and the default one is built from the process env', async () => {
    const app = express()
    app.get('/r', createAuditReadLimiter({ AUDIT_READ_LIMIT_MAX: '2' }), (_req, res) => { res.json({ ok: true }) })
    expect((await request(app).get('/r')).status).toBe(200)  // 1 of 2
    expect((await request(app).get('/r')).status).toBe(200)  // 2 of 2
    const third = await request(app).get('/r')               // 3rd is over the ceiling
    expect(third.status).toBe(429)
    expect(third.body.code).toBe('RATE_LIMIT')
    expect(typeof auditReadLimiter).toBe('function')
  })
})
