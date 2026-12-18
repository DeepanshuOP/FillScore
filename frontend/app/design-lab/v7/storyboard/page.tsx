import { FRAMES } from './frames'
import manifest from '../tiles/manifest.json'

// Gate 1 of design v7: eight monochrome frames of "Powers of Ten for one trade", from the real Gate 0 frames. Server-rendered, no script.
// Judge the order, the rhythm and what moves against what holds; the colour and the type are Gate 0's question.
export const metadata = { title: 'v7 storyboard' }

export default function Storyboard() {
  return (
    <main className="mx-auto max-w-[1440px] px-5 py-10 md:px-10 md:py-14">
      <header className="max-w-3xl">
        <p className="font-mono text-sm text-ui-graphite">Design v7, Gate 1. Development only.</p>
        <h1 className="display-md mt-3 text-ui-ink">Powers of Ten for one trade: the storyboard</h1>
        <p className="mt-4 text-ui-graphite">
          Eight frames, in scroll order. Each one is a real render of one real day of Binance prints, turned to greyscale. {manifest.provenance}.
          Under each frame: where it sits in the pinned scroll, what moves to reach it, and what holds still. Every figure printed here is
          a string from the committed manifest, made offline by the repo&apos;s measurement code.
        </p>
      </header>
      <ol className="mt-12 flex flex-col gap-16">
        {FRAMES.map((f, i) => (
          <li key={f.file} className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/design-lab/v7/storyboard/frames/${f.file}`} width={1600} height={1000} loading={i < 2 ? 'eager' : 'lazy'}
              alt={`Frame ${i + 1}, ${f.act}: ${f.title}`} className="h-auto w-full border border-ui-line" />
            <div>
              <p className="font-mono text-sm text-ui-graphite">{i + 1} of {FRAMES.length}, {f.act}</p>
              <h2 className="mt-1 text-xl text-ui-ink">{f.title}</h2>
              <dl className="mt-4 space-y-3 text-sm text-ui-ink">
                <div><dt className="font-mono text-ui-graphite">scroll</dt><dd>{f.scroll}</dd></div>
                <div><dt className="font-mono text-ui-graphite">moves</dt><dd>{f.moves}</dd></div>
                <div><dt className="font-mono text-ui-graphite">holds</dt><dd>{f.holds}</dd></div>
                <div>
                  <dt className="font-mono text-ui-graphite">values on this frame</dt>
                  <dd><ul className="font-mono">{f.values.map(v => <li key={v}>{v}</li>)}</ul></dd>
                </div>
              </dl>
            </div>
          </li>
        ))}
      </ol>
    </main>
  )
}
