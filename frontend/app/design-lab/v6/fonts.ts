import localFont from 'next/font/local'

/**
 * Design v6 prototype, direction A "Ledger" only. Instrument Serif (Rodrigo Fuenzalida, Jordan Egstad), SIL OFL 1.1; the files are the
 * Regular and Italic of `github.com/google/fonts` `ofl/instrumentserif`, cut to Latin (Basic Latin, Latin-1, Latin Extended-A and the
 * punctuation the pages print) with fontTools; the licence text is fonts/INSTRUMENT-SERIF-OFL.txt. The font has no Reserved Font Name
 * line in that file. Lab only: the lab answers 404 in production, and the font is not part of the production pages. Adding it to
 * production is an open decision (docs/design/v6/DIRECTION.md section 8, item 6): it needs Deepanshu's approval.
 */
export const instrument = localFont({
  src: [
    { path: './fonts/InstrumentSerif-Regular-latin.woff2', weight: '400', style: 'normal' },
    { path: './fonts/InstrumentSerif-Italic-latin.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--f-instrument',
  display: 'swap',
  fallback: ['ui-serif', 'Georgia', 'serif'],
})
