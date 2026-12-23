import localFont from 'next/font/local'
import { calSans, geistMono } from './ui/v8/fonts'

/**
 * The three production faces (design v9, 2026-12-23), served from the app by next/font/local.
 *  - Cal Sans (SIL OFL 1.1): headlines, page titles and card titles. Declared in app/ui/v8/fonts.ts with its subset recipe.
 *  - Geist Sans (Vercel, SIL OFL 1.1): all UI, body, table, label and axis text.
 *  - Geist Mono (Vercel, SIL OFL 1.1): figures, ids, hashes and code. Declared in app/ui/v8/fonts.ts.
 * Cabinet Grotesk and Departure Mono (v3 to v5) are declared only by the design v3 lab now (app/design-lab/v3/fonts.ts).
 */
export const geist = localFont({
  // Design v5 step 3 (LCP): the variable file of the `geist` 1.9.2 release cut to Latin (Basic Latin, Latin-1, Latin Extended-A, the
  // punctuation, arrows and math signs the app prints; 329 characters, wght axis kept): 69.5 kB became 35.8 kB. Other scripts fall
  // back to the system sans. Recipe: docs/design/v5/FONT_SUBSET.md. SIL OFL 1.1 allows it; the licence text stays in fonts/.
  src: './fonts/geist-sans-latin.woff2',
  weight: '100 900',
  variable: '--f-geist',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
})

export const fontVariables = `${geist.variable} ${calSans.variable} ${geistMono.variable}`
