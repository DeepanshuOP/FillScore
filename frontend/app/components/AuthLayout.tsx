import React from 'react';
import Link from 'next/link';
import { Calculator, Eye, History, LockKeyhole } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Logo } from './shell/Logo';

/** The four rules of the audit, stated beside every account form: what a key may do, what is read, who makes the numbers, how secrets are kept. */
const RULES = [
  [Eye, 'Read-only keys only', 'A key that can trade or withdraw is refused.'],
  [History, 'Past orders only', 'No prediction and no advice.'],
  [Calculator, 'Numbers come from code', 'A language model never writes one.'],
  [LockKeyhole, 'Secrets stay secret', 'Encrypted at rest and never shown again.'],
] as const;

/**
 * The one layout of the five account pages (log in, sign up, forgot password, reset password, verify email).
 * The form on the left, a grey plate with the rules of the audit on the right; one column on phones.
 * The page that uses it supplies the content; nothing here decides what the account page says.
 */
export default function AuthLayout({ title, intro, children, footer }: {
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-ui-surface lg:grid lg:grid-cols-2">
      <main className="flex min-h-screen flex-col px-5 py-8 sm:px-8">
        <Link href="/" aria-label="FillScore home" className="inline-flex w-fit items-center no-underline pointer-coarse:min-h-11"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="display-md text-balance text-ui-ink">{title}</h1>
          {intro ? <p className="mt-3 text-[15px] leading-6 text-ui-graphite">{intro}</p> : null}
          {/* every control of an account form is 44 px high; a button that waits for its fields is a grey block, not a faded ink one */}
          <div className={cn('mt-8 [&_input]:h-11 [&_[data-provider]]:h-11 [&_button[type=submit]]:h-11',
            '[&_button[type=submit]:disabled:not([aria-busy])]:border-ui-rule [&_button[type=submit]:disabled:not([aria-busy])]:bg-ui-overlay [&_button[type=submit]:disabled:not([aria-busy])]:text-ui-graphite [&_button[type=submit]:disabled:not([aria-busy])]:opacity-100 [&_button[type=submit]:disabled:not([aria-busy])]:shadow-none')}>{children}</div>
          {footer ? <div className="mt-8 border-t border-ui-rule pt-4 text-[13px] text-ui-graphite">{footer}</div> : null}
        </div>
      </main>
      <aside data-v8 aria-label="About FillScore" className="s-auth">
        <div>
          <p>FillScore grades how your past orders executed against the market around them.</p>
          <ul>
            {RULES.map(([Icon, name, line]) => (
              <li key={name}><Icon aria-hidden="true" /><strong>{name}</strong><span>{line}</span></li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
