import type { Metadata } from 'next'
import Link from 'next/link'
import '../../v6.css'
import '../../../../components/marketing/v6/b.css'
import { HomeScreen } from '../../HomeScreen'
import { ThemeToggle } from '../../../../components/marketing/v6/shared'

export const metadata: Metadata = { title: 'Design v6, direction B: Home' }

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme: t } = await searchParams
  const theme = t === 'dark' ? 'dark' : 'light'
  return (
    <div className="v6 v6b" data-theme={theme}>
      <header className="b-nav">
        <Link href="/design-lab/v6/b" className="b-logo">FillScore</Link>
        <nav aria-label="Direction B"><Link className="v6-btn" href="/design-lab/v6/b">Landing</Link><ThemeToggle theme={theme} p="b" /></nav>
      </header>
      <HomeScreen variant="b" />
    </div>
  )
}
