import type { Metadata } from 'next'
import Link from 'next/link'
import '../../v6.css'
import '../../../../components/marketing/v6/c.css'
import { HomeScreen } from '../../HomeScreen'
import { ThemeToggle } from '../../../../components/marketing/v6/shared'

export const metadata: Metadata = { title: 'Design v6, direction C: Home' }

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme: t } = await searchParams
  const theme = t === 'light' ? 'light' : 'dark'
  return (
    <div className="v6 v6c" data-theme={theme}>
      <header className="c-nav">
        <Link href="/design-lab/v6/c" className="c-logo">FILLSCORE</Link>
        <nav aria-label="Direction C"><Link className="v6-btn" href="/design-lab/v6/c">Landing</Link><ThemeToggle theme={theme} p="c" /></nav>
      </header>
      <HomeScreen variant="c" />
    </div>
  )
}
