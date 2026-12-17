import type { Metadata } from 'next'
import { SceneC } from '../../../components/marketing/v6/SceneC'

export const metadata: Metadata = { title: 'Design v6, direction C: Plate' }

// Direction C is ink by default; ?theme=light flips it to paper.
export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const { theme } = await searchParams
  return <SceneC theme={theme === 'light' ? 'light' : 'dark'} />
}
