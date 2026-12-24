import reviews from '../../../lib/demo/answers/reviews.json'
import { isDemoId } from '../../../lib/demo/resolve'
import { storedAnswersOn } from '../../../lib/demo/store'

/** The recorded AI review of a demo account, as the events the ml-service streams for it (written by ml-service/scripts/export_demo_reviews.py,
 *  never edited). 404 when it is not served from here; the page then asks the ml-service. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!storedAnswersOn() || !isDemoId(id)) return Response.json({ error: 'not_stored' }, { status: 404 })
  return Response.json(reviews[id], { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=31536000' } })
}
