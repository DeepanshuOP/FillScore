import Link from 'next/link'

export type ProofItem = { label: string; detail: string; href: string }

/** Verifiable facts, each a link to where a reader can check it. It replaces a customer-logo row; there are no customers to name. */
export function ProofStrip({ items, label = 'Facts you can check' }: { items: ProofItem[]; label?: string }) {
  return (
    <ul className="v8-proof" aria-label={label}>
      {items.map((it) => {
        const outside = /^https?:\/\//.test(it.href)
        const inner = (<><span className="v8-proof-label">{it.label}</span><span className="v8-proof-detail">{it.detail}</span></>)
        return (
          <li key={it.label}>
            {outside
              ? <a className="v8-proof-item" href={it.href} rel="noopener noreferrer">{inner}</a>
              : <Link className="v8-proof-item" href={it.href}>{inner}</Link>}
          </li>
        )
      })}
    </ul>
  )
}
