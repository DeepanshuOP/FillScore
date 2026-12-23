// @vitest-environment node
/** The four steps are read from the real verifier's results on the committed pack (fingerprint 993a80b17c57a4ad), not from made-up ones. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { verifyEvidencePack } from '../lib/evidenceVerify'
import { checkSteps } from './steps'

const FP = '993a80b17c57a4ad'
type Doc = { pack: { signature: string }; files: Record<string, string> }
const pack = (): Doc => JSON.parse(readFileSync(join(__dirname, '..', 'lib', '__fixtures__', 'evidence-pack.json'), 'utf8'))
const states = async (doc: unknown, trustedKey = '') => checkSteps(await verifyEvidencePack(doc, { trustedKey }), trustedKey !== '').map((s) => s.state)

describe('checkSteps', () => {
  it('nothing chosen: four waiting steps', () => expect(checkSteps(null, false).map((s) => s.state)).toEqual(['wait', 'wait', 'wait', 'wait']))
  it('a consistent pack: the key comparison is open, never passed', async () => expect(await states(pack())).toEqual(['ok', 'ok', 'ok', 'open']))
  it('with its own key trusted: all four passed', async () => expect(await states(pack(), FP)).toEqual(['ok', 'ok', 'ok', 'ok']))
  it('with another key trusted: only the last step fails', async () => expect(await states(pack(), 'ba11aa53c4961be4')).toEqual(['ok', 'ok', 'ok', 'fail']))
  it('a changed file fails step 2 and is named; the trusted key still matches', async () => {
    const doc = pack()
    doc.files['scorecard.json'] = `${doc.files['scorecard.json']} `
    const s = checkSteps(await verifyEvidencePack(doc, { trustedKey: FP }), true)
    expect(s.map((x) => x.state)).toEqual(['ok', 'fail', 'ok', 'ok'])
    expect(s[1].line).toBe('scorecard.json: the file does not match the SHA-256 in the manifest')
  })
  it('a changed signature fails step 3', async () => {
    const doc = pack()
    doc.pack.signature = (doc.pack.signature[0] === 'A' ? 'B' : 'A') + doc.pack.signature.slice(1)
    expect(await states(doc)).toEqual(['ok', 'ok', 'fail', 'open'])
  })
  it('a trusted key that cannot be read leaves the comparison open', async () => expect((await states(pack(), 'not a key'))[3]).toBe('open'))
  it('a file that is no report stops at step 1', async () => expect(await states({ hello: 1 })).toEqual(['fail', 'open', 'open', 'open']))
})
