// Reads the order summary of the account that owns the key. Run with Node 24 or later: node quickstart.ts
// Needs FILLSCORE_API_URL (for example http://localhost:3001) and FILLSCORE_API_KEY.
async function main(): Promise<void> {
  const res = await fetch(`${process.env.FILLSCORE_API_URL}/api/audit/orders-summary`, {
    headers: { Authorization: `Bearer ${process.env.FILLSCORE_API_KEY}` },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`)
  console.error(`rate limit left: ${res.headers.get('x-ratelimit-remaining')} of ${res.headers.get('x-ratelimit-limit')}`)
  console.log(JSON.stringify(await res.json()))
}

main().catch((error) => {
  console.error(String(error))
  process.exit(1)
})
