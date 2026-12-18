import path from 'path'
import { serveLabFile } from '../../../v7/labFile'

// Design v8 lab only: the still images of the Trade Inspector (made by `.work/design-v8/poster.mjs` from the live canvas).
// Route handlers do not pass through the lab layout, so serveLabFile checks the lab flag itself: 404 in production.
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  return serveLabFile(path.join(process.cwd(), 'app', 'design-lab', 'v8', 'poster'), file)
}
