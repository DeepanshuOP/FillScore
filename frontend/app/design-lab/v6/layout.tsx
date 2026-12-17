import { instrument } from './fonts'

// Design v6 prototype round (2026-12-17). Inherits the lab's guard (404 in production, DESIGN_LAB=1 only in a local production run)
// and noindex from ../layout.tsx. Prototypes, not production pages: docs/design/v6/DIRECTIONS.md.
export default function V6Layout({ children }: { children: React.ReactNode }) {
  return <div className={instrument.variable}>{children}</div>
}
