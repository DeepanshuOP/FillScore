import type { Metadata } from 'next'
import { SceneB } from '../../../components/marketing/v6/SceneB'

export const metadata: Metadata = { title: 'Design v6, direction B: Instrument' }

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme } = await searchParams
  return <SceneB theme={theme === 'dark' ? 'dark' : 'light'} />
}
