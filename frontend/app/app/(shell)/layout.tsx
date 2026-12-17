import { AppFrame } from '@/app/components/appshell/AppFrame'

/**
 * The app frame for Home, Costs, Orders, Fills, Flagged orders, Comparisons, AI review, Reports and the exchange-export check.
 * The score and measure versions left the sidebar (design v5): they are printed on the grade and in Settings under About.
 * Rendered per request: the frame reads the address (`?userId`, the period), and on a prerender that read would need a <Suspense>,
 * which React sends as a hidden second copy of the sidebar and header (e2e/single-copy.spec.ts).
 */
export const dynamic = 'force-dynamic'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>
}
