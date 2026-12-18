'use client'

import Link from 'next/link'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from './Button'

export type NavLink = { label: string; href: string }

/**
 * The floating grey tray: wordmark left, links centre, a text link and a dark pill button right. Under 900 px the links move into a
 * sheet behind a menu button (44 px); Escape closes it.
 */
export function NavTray({ links, signIn, cta, current, brand = 'FillScore', brandHref = '/design-lab/v8/home', end }: {
  links: NavLink[]
  signIn: NavLink
  cta: NavLink
  current?: string
  brand?: ReactNode
  brandHref?: string
  end?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const sheet = useId()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const link = (l: NavLink) => (
    <Link key={l.href} href={l.href} className="v8-navlink" aria-current={current === l.href ? 'page' : undefined} onClick={() => setOpen(false)}>{l.label}</Link>
  )
  return (
    <header className="v8-nav">
      <nav aria-label="Main" className="v8-nav-tray">
        <Link href={brandHref} className="v8-brand">{brand}</Link>
        <ul className="v8-nav-links">{links.map((l) => <li key={l.href}>{link(l)}</li>)}</ul>
        <div className="v8-nav-right">
          {end}
          <Link href={signIn.href} className="v8-navlink v8-nav-signin">{signIn.label}</Link>
          <Button href={cta.href} size="sm">{cta.label}</Button>
          <button type="button" className="v8-iconbtn v8-nav-menu" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls={sheet} onClick={() => setOpen((o) => !o)}>
            {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
          </button>
        </div>
      </nav>
      <div id={sheet} className="v8-nav-sheet" data-open={open ? 'true' : 'false'}>
        {links.map(link)}
        <Link href={signIn.href} className="v8-navlink" onClick={() => setOpen(false)}>{signIn.label}</Link>
      </div>
    </header>
  )
}
