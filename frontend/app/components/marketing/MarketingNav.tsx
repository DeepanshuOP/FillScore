'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { Menu } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../../ui/v8/Button'
import { Logo } from '../shell/Logo'
import { DEMO_ENTRY, SITE_ITEMS } from './siteItems'

const MarketingMenu = dynamic(() => import('./MarketingMenu'), { ssr: false })

/**
 * The marketing bar (design v9): a floating grey tray, 8 px from the window's edge, on every public page. Four items, then Log in and
 * "Try the demo"; signed in, "Open the app" takes the place of the two. It gains a hairline and a shadow once the page scrolls. A phone
 * shows the wordmark, the demo button and a menu button that opens a sheet.
 */
export function MarketingNav() {
  const { accessToken } = useAuth()
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuEver, setMenuEver] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <div data-v8 className="s-bar-host">
      <header className="s-nav" data-scrolled={scrolled} data-testid="site-bar">
        <div className="v8-nav-tray">
          <Link href="/" className="v8-brand" aria-label="FillScore home"><Logo /></Link>
          <nav aria-label="Site" className="v8-nav-links">
            {SITE_ITEMS.map(([href, label]) => (
              <Link key={href} href={href} className="v8-navlink" aria-current={pathname === href || pathname.startsWith(`${href}/`) || (href === '/docs' && ['/methodology', '/evals'].includes(pathname)) ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
          <div className="v8-nav-right">
            {accessToken ? <Button href="/app" size="sm">Open the app</Button> : (
              <>
                <Link href="/login" className="v8-navlink v8-nav-signin">Log in</Link>
                <Button href={DEMO_ENTRY} size="sm">Try the demo</Button>
              </>
            )}
            <button type="button" onClick={() => { setMenuEver(true); setMenuOpen(true) }} aria-haspopup="dialog" aria-label="Menu" className="v8-iconbtn v8-nav-menu"><Menu aria-hidden="true" className="size-5" /></button>
          </div>
        </div>
      </header>
      {menuEver ? <MarketingMenu open={menuOpen} onOpenChange={setMenuOpen} signedIn={!!accessToken} /> : null}
    </div>
  )
}
