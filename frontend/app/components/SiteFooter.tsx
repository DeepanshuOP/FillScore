import Link from 'next/link';
import { frontendCommit } from '../lib/buildInfo';
import { Logo } from './shell/Logo';
import { ThemeToggle } from './shell/ThemeToggle';

/** The footer's four columns (IA v4): Product, Docs, Trust, Legal. Every link leads to a page that exists. */
export const FOOTER_COLUMNS: ReadonlyArray<{ title: string; links: ReadonlyArray<readonly [string, string]> }> = [
  { title: 'Product', links: [['/how-it-works', 'How it works'], ['/demo', 'Demo'], ['/app/check', 'Check an exchange export'], ['/login', 'Log in']] },
  { title: 'Docs', links: [['/docs', 'Docs'], ['/methodology', 'Methodology'], ['/docs/mcp', 'MCP client'], ['/docs/package', 'Metrics package'], ['/evals', 'Evaluation'], ['/changelog', 'Changelog']] },
  { title: 'Trust', links: [['/verify', 'Verify a report'], ['/share/demo-moderate', 'Public score card'], ['/status', 'Status']] },
  { title: 'Legal', links: [['/terms', 'Terms'], ['/privacy', 'Privacy']] },
];

/** Site footer of the marketing and reading pages. The app has its own line under its sidebar. */
export default function SiteFooter() {
  return (
    <footer data-v8 className="s-foot" data-testid="site-footer">
      <div className="s-foot-block">
        <div className="s-foot-in">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-4 text-[14px] leading-6 text-ui-graphite" title={`build ${frontendCommit().slice(0, 7)}`}>
              FillScore audits past execution. It is not financial advice, and it never predicts or signals.
            </p>
            <ThemeToggle className="-ml-2.5 mt-3 min-w-0 justify-start" />
          </div>
          <nav aria-label="Footer" className="s-foot-cols">
            {FOOTER_COLUMNS.map((c) => (
              <div key={c.title}>
                <p>{c.title}</p>
                <ul>
                  {c.links.map(([href, label]) => (
                    <li key={`${c.title}-${label}`}><Link href={href}>{label}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <span className="s-foot-name" aria-hidden="true">FillScore</span>
      </div>
    </footer>
  );
}
