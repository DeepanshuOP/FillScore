import { Markdown } from '../docs/markdown'
import { KIND_LABEL, PRODUCT_CHANGES, VERSIONS } from './changelogData'

/** The text of /changelog: the product changes (markdown), then every scoring and measurement version with its date, what changed and its hash. */
export function ChangelogBody() {
  return (
    <>
      <h1 className="display-md text-ui-ink">Changelog</h1>
      <p className="mt-3 max-w-[60ch] text-[16px] text-ui-graphite">What changed in the product, and which version of the scoring and the measurement stands behind a grade. FillScore audits past execution; nothing here predicts or advises.</p>

      <section aria-labelledby="product-changes" className="mt-10">
        <h2 id="product-changes" className="text-[22px] font-bold tracking-[-0.015em] text-ui-ink">Product changes</h2>
        <div className="mt-4"><Markdown source={PRODUCT_CHANGES} /></div>
      </section>

      <section aria-labelledby="versions" className="mt-14">
        <h2 id="versions" className="text-[22px] font-bold tracking-[-0.015em] text-ui-ink">Scoring and measurement versions</h2>
        <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-ui-graphite">
          A grade is stored with its version and the SHA-256 of the version file, and a signed report carries both. A change to a rule is a new version with a new hash, so a published grade does not change under its version. The earlier rule-based score (v1) is frozen and has no version file. The date is the day the version file was committed.
        </p>
        <ol className="mt-6 flex flex-col" data-testid="version-list">
          {VERSIONS.map((v) => (
            <li key={`${v.kind}-${v.id}`} className="border-t border-ui-rule py-5 last:border-b" data-version={v.id}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-[18px] font-bold tracking-[-0.01em] text-ui-ink">{v.title}</h3>
                <span className="font-mono text-[12px] tracking-[0.06em] text-ui-graphite uppercase">{KIND_LABEL[v.kind]}</span>
                <time dateTime={v.date} className="text-[14px] text-ui-graphite">{v.date}</time>
              </div>
              <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-ui-ink">{v.changed}</p>
              <p className="mt-2 text-[13px] text-ui-graphite">SHA-256 of <code className="font-mono [overflow-wrap:anywhere]">{v.source}</code></p>
              <code className="mt-1 block rounded-[3px] border border-dashed border-ui-edge bg-ui-overlay px-2 py-1 font-mono text-[12px] leading-snug text-ui-ink [overflow-wrap:anywhere]">{v.sha256}</code>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
