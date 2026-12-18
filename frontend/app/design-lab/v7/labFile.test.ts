// @vitest-environment node
import { mkdtemp, writeFile } from 'fs/promises'
import os from 'os'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { serveLabFile } from './labFile'

// Design v7: the tiles and storyboard images are served by route handlers, which do not pass through the lab layout's 404.
// So the handler itself must answer 404 in production, refuse any name that is not a plain lowercase file name with a known
// extension, and send the right content type in the lab.
const DEV = { NODE_ENV: 'development' } as Record<string, string | undefined>
const PROD = { NODE_ENV: 'production' } as Record<string, string | undefined>
const PROD_LAB_ON = { NODE_ENV: 'production', DESIGN_LAB: '1' } as Record<string, string | undefined>
const ON_VERCEL = { NODE_ENV: 'production', DESIGN_LAB: '1', VERCEL_ENV: 'production' } as Record<string, string | undefined>

async function dirWith(files: Record<string, Uint8Array | string>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'v7-lab-'))
  for (const [n, b] of Object.entries(files)) await writeFile(path.join(dir, n), b)
  return dir
}

describe('serveLabFile', () => {
  it('serves bytes with the content type of the extension in the lab', async () => {
    const dir = await dirWith({ 'day24h.bin': new Uint8Array([1, 2, 3, 255]), 'manifest.json': '{"a":1}', 'f1.png': new Uint8Array([137, 80]) })
    const bin = await serveLabFile(dir, 'day24h.bin', DEV)
    expect(bin.status).toBe(200)
    expect(bin.headers.get('content-type')).toBe('application/octet-stream')
    expect([...new Uint8Array(await bin.arrayBuffer())]).toEqual([1, 2, 3, 255])
    expect((await serveLabFile(dir, 'manifest.json', DEV)).headers.get('content-type')).toBe('application/json')
    expect((await serveLabFile(dir, 'f1.png', DEV)).headers.get('content-type')).toBe('image/png')
  })
  it('answers 404 in a production process, with or without DESIGN_LAB unset, and always on a deployed production site', async () => {
    const dir = await dirWith({ 'a.bin': new Uint8Array([1]) })
    expect((await serveLabFile(dir, 'a.bin', PROD)).status).toBe(404)
    expect((await serveLabFile(dir, 'a.bin', ON_VERCEL)).status).toBe(404)
    expect((await serveLabFile(dir, 'a.bin', PROD_LAB_ON)).status).toBe(200)     // the local production build used for the captures
  })
  it('refuses names that are not a plain lowercase file name with a known extension', async () => {
    const dir = await dirWith({ 'a.bin': new Uint8Array([1]), 'secret.txt': 'x', 'UP.bin': new Uint8Array([1]) })
    for (const bad of ['../a.bin', '..%2Fa.bin', 'a/b.bin', '.hidden.bin', 'secret.txt', 'UP.bin', 'a.bin.gz', '', 'a.BIN', '%2e%2e', 'a b.bin']) {
      expect((await serveLabFile(dir, bad, DEV)).status, bad).toBe(404)
    }
  })
  it('answers 404 for a missing file', async () => {
    const dir = await dirWith({})
    expect((await serveLabFile(dir, 'nothing.bin', DEV)).status).toBe(404)
  })
})
