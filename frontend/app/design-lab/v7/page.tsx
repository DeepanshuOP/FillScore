import Link from 'next/link'

/** Design v7 index (development only; answers 404 in production through the lab layout). */
export default function V7Index() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="display-md text-ui-ink">Design v7: Powers of Ten for one trade</h1>
      <p className="mt-3 text-ui-graphite">A vertical slice behind two review gates. Gate 0 is a set of PNG frames in <code>.work/design-v7/gate0/</code>.</p>
      <ul className="mt-8 flex flex-col gap-2">
        <li><Link href="/design-lab/v7/storyboard" className="text-ui-ink">Gate 1: the storyboard</Link></li>
      </ul>
    </main>
  )
}
