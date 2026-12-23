import { serverApiBase } from '../../lib/serverApiBase';
import { siteHost } from '../../lib/siteHost';
import { Metadata } from 'next';
import Link from 'next/link';
import ShareButtons from './ShareButtons';
import { fetchShareCard } from './served';
import { shareCardView } from './shareCard';
import { MarketingNav } from '../../components/marketing/MarketingNav';
import SiteFooter from '../../components/SiteFooter';
import { GradeChip } from '../../ui/GradeChip';
import { ProvenanceChip } from '../../ui/ProvenanceChip';
import { buttonClass } from '../../ui/buttonClass';

type Props = {
  params: Promise<{ userId: string }>;
};

/** The one served source of the card (see `shareCard.ts`): the title, the description, the card and the share text all come from its view. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { userId } = await params;
  const data = await fetchShareCard(userId, 3600);
  if (!data) return { title: 'FillScore' };
  const { title, description } = shareCardView(data);
  return {
    title,
    description,
    openGraph: { title, description, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function SharePage({ params }: Props) {
  const { userId } = await params;
  const data = await fetchShareCard(userId, 60);

  if (!data) {
    return (
      <>
        <MarketingNav />
        <main id="main" data-v8>
          <div className="s-rail flex flex-col items-center px-5 pt-44 pb-32 text-center">
            <h1 className="v8-display">This score card is no longer available.</h1>
            <Link href="/" className={buttonClass('primary', 'md', 'mt-8 h-11 no-underline')}>Go to the home page</Link>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const view = shareCardView(data);

  // the site's page: the head and what a visitor can do on the left, the card on its grey plate on the right; on a phone the card comes second
  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <div className="s-rail s-share">
          <header className="s-share-head">
            <h1 className="v8-display">Score card</h1>
            <p className="v8-lead">How past orders were executed, compared with public trades. A finding about the past, not advice.</p>
          </header>

          <div className="s-share-plate">
            <article className="s-cell s-share-card" data-testid="share-card">
              <h2>Execution grade</h2>
              <p>{view.lead ? view.lead.label : view.leadMissing}</p>
              {view.lead ? (
                <div className="s-share-grade">
                  <GradeChip grade={view.lead.grade} size="xl" label={`Grade ${view.lead.grade}`} />
                  <p data-testid="share-grade">{view.lead.line}</p>
                </div>
              ) : null}
              {view.locked ? <p data-testid="share-locked">Rule-based grade (scoring v1, locked): {view.locked}</p> : null}
              <dl className="s-parts">
                {view.rows.map((r) => (<div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>))}
              </dl>
              <div><ProvenanceChip dataSource={data.dataSource} /></div>
              <small>Scoring is deterministic code; no language model wrote a number on this page.</small>
            </article>
          </div>

          <div className="s-share-do">
            <ShareButtons shareUrl={`${process.env.NEXT_PUBLIC_SITE_URL || ''}/share/${userId}`} shareTitle={view.shareTitle} shareText={view.shareText} />
            <div>
              <p>See how your own orders executed.</p>
              <Link href="/" className={buttonClass('primary', 'md', 'h-11 no-underline')}>Get your FillScore</Link>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
