import type { Metadata } from 'next'
import Link from 'next/link'
import '../../v6.css'
import '../../../../components/marketing/v6/a.css'
import { HomeScreen } from '../../HomeScreen'
import { ThemeToggle } from '../../../../components/marketing/v6/shared'

export const metadata: Metadata = { title: 'Design v6, direction A: Home' }

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme: t } = await searchParams
  const theme = t === 'dark' ? 'dark' : 'light'
  return (
    <div className="v6 v6a" data-theme={theme}>
      <header className="a-nav">
        <Link href="/design-lab/v6/a" className="a-logo">FillScore<span aria-hidden="true">.</span></Link>
        <nav aria-label="Direction A"><Link className="v6-btn" href="/design-lab/v6/a">Landing</Link><ThemeToggle theme={theme} p="a" /></nav>
      </header>
      <HomeScreen variant="a" />
    </div>
  )
}
