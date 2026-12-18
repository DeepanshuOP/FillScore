import localFont from 'next/font/local'

/**
 * Design v8 faces. Body stays Geist (app/fonts.ts, variable `--f-geist`).
 *  - Cal Sans v2.1.1 (npm `cal-sans`, github.com/calcom/sans), SIL Open Font License 1.1, "free for commercial and personal use";
 *    licence text in app/fonts/CALSANS-OFL.txt. The OFL header names no Reserved Font Name, so a subset may keep the name.
 *    Recipe: opsz pinned at 45, GEOM at 50, YTAS and SHRP at their defaults, ital 0, wght kept 500 to 700, cut to Latin
 *    (Basic Latin, Latin-1, Latin Extended-A and the punctuation the site prints): 290 kB became 31.5 kB. Display and headings only.
 *  - Geist Mono (Vercel, SIL OFL 1.1, from the `geist` 1.9.2 release; licence text in app/fonts/GEIST-OFL.txt), the variable file cut to
 *    the same Latin range with kern, calt, tnum and zero kept: 71 kB became 22.5 kB. All figures use it with tabular numbers.
 */
export const calSans = localFont({
  src: '../../fonts/calsans-display-latin.woff2',
  weight: '500 700',
  variable: '--f-calsans',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
})

export const geistMono = localFont({
  src: '../../fonts/geist-mono-latin.woff2',
  weight: '100 900',
  variable: '--f-geistmono',
  display: 'swap',
  preload: false, // figures sit below the first screen; the headline face is the one on the LCP path
  fallback: ['ui-monospace', 'monospace'],
})

export const v8FontVariables = `${calSans.variable} ${geistMono.variable}`
