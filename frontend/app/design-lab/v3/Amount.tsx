/**
 * A served figure as plain text. The fraction is split into its own span so the lab can give it a tone step.
 * It never animates: no figure rolls or counts (order of 2026-12-18).
 */
export function Amount({ text, className }: { text: string; className?: string }) {
  const i = text.lastIndexOf('.')
  return <span className={className}>{i > 0 ? (<><span className="int">{text.slice(0, i)}</span><span className="dec">{text.slice(i)}</span></>) : text}</span>
}
