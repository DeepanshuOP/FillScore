import { labDir, serveLabFile } from '../../../labFile'

// Design v7 lab only: the storyboard images. 404 in production (see labFile.ts).
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  return serveLabFile(labDir('storyboard', 'images'), file)
}
