import { readFile } from 'fs/promises'
import path from 'path'
import { designLabEnabled } from '../enabled'

/**
 * Serves one file of the design v7 lab (a tile, the manifest, a storyboard image). Route handlers do not pass through the lab
 * layout's notFound(), so this checks `designLabEnabled` itself: in a production process (without DESIGN_LAB=1, and always on
 * a deployed production site) every answer is 404. A name must be a plain lowercase file name with a known extension, so no
 * path can leave the folder.
 */
const TYPES: Record<string, string> = { bin: 'application/octet-stream', json: 'application/json', png: 'image/png', webp: 'image/webp' }
const NAME = /^([a-z0-9][a-z0-9-]*)\.(bin|json|png|webp)$/

const notFound = () => new Response('Not Found', { status: 404 })

export async function serveLabFile(dir: string, name: string, env: Record<string, string | undefined> = process.env): Promise<Response> {
  if (!designLabEnabled(env)) return notFound()
  const m = NAME.exec(name)
  if (!m) return notFound()
  try {
    const bytes = await readFile(path.join(dir, name))
    return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': TYPES[m[2]], 'cache-control': 'no-cache' } })
  } catch {
    return notFound()
  }
}

/** The lab's folders, resolved from the frontend root (the process directory of `next dev` and `next start`). */
export const labDir = (...parts: string[]) => path.join(process.cwd(), 'app', 'design-lab', 'v7', ...parts)
