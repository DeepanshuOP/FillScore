import Link from 'next/link'
import { ThemeToggle } from '../../../components/shell/ThemeToggle'
import { AppShell, type ShellNavItem } from '../../../ui/v8/AppShell'
import { AppHome } from '../../../ui/v8/home/AppHome'
import '../../../ui/v8/home/home.css'
import { isAllowedDemoId } from '../../../utils/dashboardMode'

export const dynamic = 'force-dynamic'

const ACCOUNTS = ['demo-moderate', 'demo-disciplined', 'demo-aggressive'] as const

/**
 * The app's Home in the v8 language, for a demo account (`?account=`; the three visible demos only). It reads the same API the
 * production Home reads (`/api/audit/...`), in the browser, so it needs the backend: `scripts/dev.sh` serves it. The other pages of
 * the sidebar are the current ones (their v8 versions are planned in docs/design/v8/PAGES.md). Dev only: the lab layout answers 404
 * in production.
 */
export default async function AppHomeLab({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { account: asked } = await searchParams
  const account = isAllowedDemoId(asked ?? null) ? asked! : 'demo-moderate'
  const q = `?userId=${account}`
  const nav: ShellNavItem[] = [
    { id: 'home', label: 'Home', href: `/design-lab/v8/app?account=${account}` },
    { id: 'orders', label: 'Orders', href: `/app/orders${q}` },
    { id: 'costs', label: 'Costs', href: `/app/costs${q}` },
    { id: 'flagged', label: 'Flagged orders', href: `/app/flagged${q}` },
    { id: 'compare', label: 'Comparisons', href: `/app/compare${q}` },
    { id: 'reports', label: 'Reports', href: `/app/reports${q}` },
  ]
  return (
    <AppShell nav={nav} activeId="home" title="Home" actions={<ThemeToggle />}
      account={(
        <div className="v8-acct">
          <p className="v8-acct-label">Demo account</p>
          <ul>{ACCOUNTS.map((a) => <li key={a}><Link href={`/design-lab/v8/app?account=${a}`} aria-current={a === account ? 'true' : undefined}>{a.replace('demo-', '')}</Link></li>)}</ul>
        </div>
      )}>
      <AppHome key={account} account={account} />
    </AppShell>
  )
}
