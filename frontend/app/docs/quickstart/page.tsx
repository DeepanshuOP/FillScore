import type { Metadata } from 'next'
import Link from 'next/link'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const metadata: Metadata = { title: 'Quickstart — FillScore Docs' }

const EXAMPLES = [
  { id: 'curl', title: 'curl', file: 'quickstart.sh' },
  { id: 'typescript', title: 'TypeScript', file: 'quickstart.ts' },
  { id: 'python', title: 'Python', file: 'quickstart.py' },
] as const

/** The three programs below are the files in app/docs/quickstart/examples; the e2e test quickstart.spec.ts runs those same files against the local server with a real key. */
export default function Quickstart() {
  const dir = join(process.cwd(), 'app/docs/quickstart/examples')
  return (
    <div>
      <h1 className="text-[32px] font-semibold leading-tight text-ui-ink">Quickstart</h1>
      <p className="mt-3 text-[16px] leading-7 text-ui-graphite">
        Read your own measured orders with a personal API key. The key can only read, only the data of the scopes ticked when it was made, and only your own account.
        Every route is listed in the <Link className="underline" href="/docs/api">API reference</Link>.
      </p>

      <h2 className="mt-8 text-[20px] font-semibold text-ui-ink">1. Make a key</h2>
      <p className="mt-2 text-[16px] leading-7 text-ui-graphite">
        In <Link className="underline" href="/app/settings?section=api-keys">Settings, API keys</Link>, give the key a name, tick the scopes it needs
        (orders and score are ticked by default) and copy it. It is shown once. The examples below read the order summary, which needs the orders scope.
      </p>

      <h2 className="mt-8 text-[20px] font-semibold text-ui-ink">2. Set two variables</h2>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-ui-overlay p-4 font-ui-mono text-[13px] leading-6 text-ui-ink">{`export FILLSCORE_API_URL=https://fillscore-api.onrender.com\nexport FILLSCORE_API_KEY=fsk_...`}</pre>

      <h2 className="mt-8 text-[20px] font-semibold text-ui-ink">3. Call the API</h2>
      {EXAMPLES.map((e) => (
        <section key={e.id} aria-labelledby={`ex-${e.id}`} className="mt-4">
          <h3 id={`ex-${e.id}`} className="text-[16px] font-semibold text-ui-ink">{e.title} <span className="font-ui-mono text-[13px] font-normal text-ui-graphite">{e.file}</span></h3>
          <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-xl bg-ui-overlay p-4 font-ui-mono text-[13px] leading-6 text-ui-ink" data-testid={`example-${e.id}`}>{readFileSync(join(dir, e.file), 'utf8')}</pre>
        </section>
      ))}

      <h2 className="mt-8 text-[20px] font-semibold text-ui-ink">What comes back</h2>
      <p className="mt-2 text-[16px] leading-7 text-ui-graphite">
        JSON about past orders. A figure that could not be measured is absent or marked as insufficient data; nothing is estimated.
        Each answer to a request made with a key carries <code className="font-ui-mono text-[14px]">X-RateLimit-Limit</code>, <code className="font-ui-mono text-[14px]">X-RateLimit-Remaining</code> and{' '}
        <code className="font-ui-mono text-[14px]">X-RateLimit-Reset</code> (the epoch second the window ends). A key may make 60 requests a minute; over that the answer is 429 with <code className="font-ui-mono text-[14px]">Retry-After</code>.
        A route outside the key&apos;s scopes answers 403 with <code className="font-ui-mono text-[14px]">api_key_scope</code> and the scope it needs. The last 100 requests of each key are listed under it in Settings.
      </p>
    </div>
  )
}
