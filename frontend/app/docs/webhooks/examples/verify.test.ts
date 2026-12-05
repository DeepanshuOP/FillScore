// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { verifyFillScoreWebhook } from './verify'

// Order of 2026-12-05, C2. The two receiver examples shown on /docs/webhooks are these files, checked here against a value made by Python's
// hmac module (not by FillScore code): HMAC-SHA256("whsec_test_secret", "1700000000." + BODY).
const BODY = '{"event":"sync.completed","data":{"n":1}}'
const SECRET = 'whsec_test_secret'
const T = 1_700_000_000
const HEADER = `t=${T},v1=1073af5d1958ef6a56e107bbb90e258b79dc8830083d1fd162c1623af602ee0a`

describe('verify.ts (Node)', () => {
  it('accepts the reference signature', () => expect(verifyFillScoreWebhook(SECRET, HEADER, BODY, T)).toBe(true))
  it('refuses a wrong secret, a changed body, an old timestamp (301 s) and garbage; accepts 299 s', () => {
    expect(verifyFillScoreWebhook('whsec_other', HEADER, BODY, T)).toBe(false)
    expect(verifyFillScoreWebhook(SECRET, HEADER, BODY.replace('1', '2'), T)).toBe(false)
    expect(verifyFillScoreWebhook(SECRET, HEADER, BODY, T + 301)).toBe(false)
    expect(verifyFillScoreWebhook(SECRET, HEADER, BODY, T + 299)).toBe(true)
    expect(verifyFillScoreWebhook(SECRET, 'garbage', BODY, T)).toBe(false)
    expect(verifyFillScoreWebhook(SECRET, '', BODY, T)).toBe(false)
  })
})

describe('verify.py (Python)', () => {
  const run = (secret: string, header: string, body: string, now: number) => spawnSync('python3', ['-I', '-c', [
    'import importlib.util, sys',
    'spec = importlib.util.spec_from_file_location("v", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'print(m.verify_fillscore_webhook(sys.argv[2], sys.argv[3], sys.argv[4], now=int(sys.argv[5])))',
  ].join('\n'), join(__dirname, 'verify.py'), secret, header, body, String(now)], { encoding: 'utf8' })
  it('accepts the reference signature and refuses the same cases', () => {
    expect(run(SECRET, HEADER, BODY, T).stdout.trim()).toBe('True')
    expect(run('whsec_other', HEADER, BODY, T).stdout.trim()).toBe('False')
    expect(run(SECRET, HEADER, BODY.replace('1', '2'), T).stdout.trim()).toBe('False')
    expect(run(SECRET, HEADER, BODY, T + 301).stdout.trim()).toBe('False')
    expect(run(SECRET, HEADER, BODY, T + 299).stdout.trim()).toBe('True')
    expect(run(SECRET, 'garbage', BODY, T).stdout.trim()).toBe('False')
  })
})
