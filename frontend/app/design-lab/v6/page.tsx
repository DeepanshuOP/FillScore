import Link from 'next/link'

/** Index of the v6 prototypes (development only; 404 in production). */
export default function V6Index() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="display-md text-ui-ink">Design v6: three directions</h1>
      <p className="mt-3 text-ui-graphite">Clickable prototypes with real demo data from the API. Development only. Add ?theme=dark to any page.</p>
      <ul className="mt-8 flex flex-col gap-3">
        {[['a', 'A: Ledger (paper, serif, printing)'], ['b', 'B: Instrument (product-forward, depth)'], ['c', 'C: Plate (monumental type, ground inversion)']].map(([k, label]) => (
          <li key={k} className="flex flex-wrap gap-4">
            <Link href={`/design-lab/v6/${k}`} className="text-ui-ink underline">{label}</Link>
            <Link href={`/design-lab/v6/${k}/app`} className="text-ui-graphite underline">Home screen</Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
