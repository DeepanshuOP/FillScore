// Design v3 lab only (2026-11-20). Candidates for the specimen; the chosen pair per direction is in each tokens page.
// Sources: Cabinet Grotesk and Clash Grotesk from Fontshare (Indian Type Foundry), Departure Mono (Helena Zhang, OFL,
// GitHub release 1.500), Martian Mono, Fragment Mono and Archivo from Google Fonts. Downloaded 2026-11-20.

// Design v5 step 7 (performance): the lab-only fonts were `next/font/local` declarations, and Next puts every such declaration in the
// shared stylesheet of the whole site, so every production page preloaded font files it never uses. They are plain `@font-face` rules
// now, in `v3.css` (loaded by the lab's own layout only), under the class `fs-v3-fonts`, which sets the `--f-*` variables the lab's CSS
// reads. Cabinet Grotesk and Departure Mono joined them on 2026-12-23, when design v9 took them out of production.
export const fontVars = 'fs-v3-fonts'
