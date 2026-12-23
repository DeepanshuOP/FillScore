/**
 * Grade colours as hex, for surfaces that cannot read CSS variables (the Open Graph image is a raster). Every grade wears the light
 * theme's ink (app/ui/tokens.css, --ui-grade-a ... --ui-grade-f); a test keeps the two equal. The mark is the auditor's, never a
 * good/bad colour.
 */
const INK = '#242424'
const GRADE: Record<string, string> = { A: INK, B: INK, C: INK, D: INK, F: INK }

export function getGradeColor(grade: string): string {
  return GRADE[grade] ?? '#5F6570'   // unknown grade: the light theme's graphite
}
