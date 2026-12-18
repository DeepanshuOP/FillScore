import Link from 'next/link'
import type { ReactNode } from 'react'

export type ShellNavItem = { id: string; label: string; href: string; icon?: ReactNode }

/**
 * The product frame: a grey left sidebar of nouns, a grey top bar with the page title, and one white content area with a rounded edge.
 * Under 900 px the sidebar is replaced by the top bar and a scrolling strip of the same links. A banner (provenance) sits above the
 * content. One <main> landmark; a skip link comes first.
 */
export function AppShell({ nav, activeId, title, banner, actions, account, brandHref = '/design-lab/v8/app', children }: {
  nav: ShellNavItem[]
  activeId: string
  title: string
  banner?: ReactNode
  actions?: ReactNode
  account?: ReactNode
  brandHref?: string
  children: ReactNode
}) {
  const item = (n: ShellNavItem) => (
    <Link key={n.id} href={n.href} className="v8-navlink" aria-current={n.id === activeId ? 'page' : undefined}>
      {n.icon}{n.label}
    </Link>
  )
  return (
    <div className="v8-shell">
      <a className="v8-skip" href="#v8-main">Skip to content</a>
      <aside className="v8-side" aria-label="Sidebar">
        <Link href={brandHref} className="v8-brand" style={{ padding: '0 14px' }}>FillScore</Link>
        <nav aria-label="Product"><ul className="v8-side-nav">{nav.map((n) => <li key={n.id}>{item(n)}</li>)}</ul></nav>
        {account ? <div style={{ marginTop: 'auto', padding: '8px 4px 0' }}>{account}</div> : null}
      </aside>
      <div className="v8-col">
        <div className="v8-topbar">
          <Link href={brandHref} className="v8-brand">FillScore</Link>
          <h1>{title}</h1>
          <div className="v8-topbar-actions">{actions}</div>
        </div>
        <ul className="v8-strip" aria-label="Pages">{nav.map((n) => <li key={n.id}>{item(n)}</li>)}</ul>
        <main id="v8-main" className="v8-content" tabIndex={-1}>
          {banner}
          <div className="v8-content-inner">{children}</div>
        </main>
      </div>
    </div>
  )
}
