import sample from '../../lib/demo/answers/sample-check.json'

/** The check of the committed sample file. It is the same for everyone and never changes, so it does not wait for the ml-service. */
export const POST = () => Response.json(sample, { headers: { 'Cache-Control': 'no-store' } })
