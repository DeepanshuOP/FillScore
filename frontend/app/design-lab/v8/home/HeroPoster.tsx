/**
 * The still of the Trade Inspector's first frame (24 h). It is in the server HTML, so it is the largest contentful paint; the canvas
 * replaces it when the first tile has loaded. Made from the canvas itself, so the two match: `.work/design-v8/poster.mjs`.
 * One picture per theme; the one that does not match the theme is `display: none` and lazy, so it is never fetched.
 */
const BASE = '/design-lab/v8/poster'
// the stills' pixel sizes: wide 1118 x 477 CSS px and tall 336 x 370 CSS px (the stage inside the plate), both at 2x (the stage ratios in inspector.css).
// The light stills were regenerated for v8.1 (the fill label is a callout card now); the dark ones are from v8 and are regenerated later.
const SIZES = { wide: [2236, 954], tall: [672, 740] } as const

export function HeroPoster({ alt }: { alt: string }) {
  return (
    <>
      {(['light', 'dark'] as const).map((theme) => (
        <picture key={theme} className={`v8-poster-${theme}`}>
          <source media="(min-width: 720px)" srcSet={`${BASE}/poster-${theme}-wide.webp`} width={SIZES.wide[0]} height={SIZES.wide[1]} />
          <img src={`${BASE}/poster-${theme}-tall.webp`} width={SIZES.tall[0]} height={SIZES.tall[1]} alt={theme === 'light' ? alt : ''}
            {...(theme === 'light' ? { fetchPriority: 'high' as const, decoding: 'async' as const } : { loading: 'lazy' as const })} />
        </picture>
      ))}
    </>
  )
}
