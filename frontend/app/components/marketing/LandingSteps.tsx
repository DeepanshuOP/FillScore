import { KeyRound, ReceiptText, ScanLine } from 'lucide-react'

const STEPS = [
  { Icon: KeyRound, title: 'Connect a read-only key', body: 'Keys that can trade or withdraw are refused before anything is stored.' },
  { Icon: ScanLine, title: 'Each fill is measured', body: 'Against the exchange’s public trades and the price when the order arrived, by code you can read.' },
  { Icon: ReceiptText, title: 'You get receipts and a grade', body: 'A receipt per order, a grade per account, and a signed report anyone can verify.' },
]

/** The three steps under the hero (design v5, PROPOSAL §5). Plain cards: an icon, a 17 px title, a 15 px sentence. */
export function LandingSteps() {
  return (
    <section aria-label="How it works" className="mx-auto max-w-[1200px] px-[var(--ui-gutter)] pb-16 pt-4">
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map(({ Icon, title, body }) => (
          <li key={title} className="rounded-xl border border-ui-rule bg-ui-raised p-5">
            <Icon size={22} aria-hidden="true" className="text-ui-pen-ink" />
            <h2 className="mt-3 text-[17px] font-semibold text-ui-ink">{title}</h2>
            <p className="mt-1 text-[15px] text-ui-graphite">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
