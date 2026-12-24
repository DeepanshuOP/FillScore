/**
 * The answer to "is this visitor logged in?" for a browser that carries no login cookie: 204, exactly what the API says to it. Every page
 * asks this first and waits, so without it a sleeping API would hold up the demo. A browser with the cookie is still sent to the API.
 */
export const POST = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
