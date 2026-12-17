import type { Metadata } from 'next'
import { SceneA } from '../../../components/marketing/v6/SceneA'

export const metadata: Metadata = { title: 'Design v6, direction A: Ledger' }

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme } = await searchParams
  return <SceneA theme={theme === 'dark' ? 'dark' : 'light'} />
}
