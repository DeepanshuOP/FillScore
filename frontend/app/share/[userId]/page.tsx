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
import { Card } from '../../ui/blocks';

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
        <main className="min-h-screen bg-ui-surface">
          <div className="mx-auto flex max-w-[1240px] flex-col items-center px-5 pt-40 text-center sm:px-8">
            <h1 className="display-md text-ui-ink">This score card is no longer available.</h1>
            <Link href="/" className={buttonClass('secondary', 'md', 'mt-8 no-underline')}>Go to the home page</Link>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const view = shareCardView(data);

  // v5 page template: a 24 px page title, one sentence, then a white card (16 px title, 14 px body, 12 px source line); sentence-case labels
  return (
    <>
      <MarketingNav />
      <main className="min-h-screen bg-ui-surface pb-24">
        <div className="mx-auto max-w-[640px] px-5 pt-28 sm:px-8">
          <h1 className="text-[24px] font-semibold text-ui-ink">Score card</h1>
          <p className="mt-1 text-[14px] text-ui-graphite">How past orders were executed, compared with public trades. A finding about the past, not advice.</p>

          <Card title="Execution grade" sentence={view.lead ? view.lead.label : view.leadMissing} source="Scoring is deterministic code; no language model wrote a number on this page." className="mt-6" testid="share-card">
            {view.lead ? (
              <div className="flex items-center gap-4">
                <GradeChip grade={view.lead.grade} size="xl" label={`Grade ${view.lead.grade}`} />
                <p className="text-[24px] font-semibold text-ui-ink" data-testid="share-grade">{view.lead.line}</p>
              </div>
            ) : null}
            {view.locked ? <p className="text-[14px] text-ui-graphite" data-testid="share-locked">Rule-based grade (scoring v1, locked): {view.locked}</p> : null}
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-[14px]">
              {view.rows.map((r) => (<div key={r.label} className="contents"><dt className="text-ui-graphite">{r.label}</dt><dd className="text-ui-ink">{r.value}</dd></div>))}
            </dl>
            <div><ProvenanceChip dataSource={data.dataSource} /></div>
          </Card>

          <div className="mt-8 flex flex-col items-center gap-5 text-center">
            <p className="text-[15px] text-ui-graphite">See how your own orders executed.</p>
            <Link href="/" className={buttonClass('primary', 'md', 'no-underline')}>Get your FillScore</Link>
            <ShareButtons shareUrl={`${process.env.NEXT_PUBLIC_SITE_URL || ''}/share/${userId}`} shareTitle={view.shareTitle} shareText={view.shareText} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
