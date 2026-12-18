import type { Metadata } from 'next'
import '../../ui/v8/v8.css'
import { v8FontVariables } from '../../ui/v8/fonts'

// Design v8 lab. The parent layout (`design-lab/layout.tsx`) answers 404 in production unless DESIGN_LAB=1, so every page below is
// dev-only. Everything here wears the v8 stylesheet through [data-v8]; no production page imports it.
export const metadata: Metadata = { title: 'Design lab v8', robots: { index: false, follow: false } }

export default function V8Layout({ children }: { children: React.ReactNode }) {
  return <div data-v8 className={`${v8FontVariables} min-h-dvh`}>{children}</div>
}
