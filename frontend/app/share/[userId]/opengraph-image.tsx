import { ImageResponse } from 'next/og';
import { siteHost } from '../../lib/siteHost';
import { getGradeColor } from '../../utils/gradeColor';
import { fetchShareCard } from './served';
import { shareCardView } from './shareCard';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

type Props = {
  params: Promise<{ userId: string }>;
};

// Design v9: one white card on the grey ground, the grade in a plate of its own. A raster, so the light theme's hex values are
// used here and only here (tokens.css). System sans-serif: the web fonts are not loaded here.
const PAPER = '#F3F4F6';
const RECEIPT = '#FFFFFF';
const INK = '#242424';
const GRAPHITE = '#5F6570';
const RULE = '#E5E7EB';
const FONT = 'system-ui, sans-serif';
const MONO = 'ui-monospace, monospace';

function Generic({ note }: { note?: string }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER, color: INK, fontFamily: FONT }}>
      <div style={{ display: 'flex', fontSize: 80, fontWeight: 900, letterSpacing: -3 }}>FillScore</div>
      <div style={{ display: 'flex', fontSize: 30, marginTop: 20, color: GRAPHITE }}>Every fill, compared with public trades.</div>
      {note ? <div style={{ display: 'flex', fontSize: 24, marginTop: 20, color: GRAPHITE, fontFamily: MONO }}>{note}</div> : null}
    </div>
  );
}

export default async function Image({ params }: Props) {
  const { userId } = await params;

  try {
    const data = await fetchShareCard(userId, 3600);
    // no card, or a card with no grade at all: the generic image, never a made-up grade
    const view = data ? shareCardView(data) : null;
    if (!data || !view || !view.lead) {
      return new ImageResponse(<Generic note={siteHost() || undefined} />, { ...size });
    }

    // every line below is a string of the one card view (the title's grade line is the card's and the image's)
    const lead = view.lead;
    const stamp = getGradeColor(lead.grade);

    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER, fontFamily: FONT }}>
          <div style={{ display: 'flex', flexDirection: 'column', width: 1000, height: 510, backgroundColor: RECEIPT, color: INK, padding: '44px 56px', borderRadius: 32, border: `1px solid ${RULE}`, boxShadow: '0 24px 60px -20px rgba(15,30,50,0.22)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', width: '100%' }}>
              <div style={{ display: 'flex', fontSize: 52, fontWeight: 900, letterSpacing: -2 }}>FillScore</div>
              <div style={{ display: 'flex', fontSize: 22, color: GRAPHITE, fontFamily: MONO }}>{data.period}</div>
            </div>
            <div style={{ display: 'flex', fontSize: 20, color: GRAPHITE, fontFamily: MONO, marginTop: 6 }}>
              {`Score card. ${view.provenance}`}
            </div>
            <div style={{ display: 'flex', borderTop: `1px solid ${RULE}`, marginTop: 22 }} />
            <div style={{ display: 'flex', flex: 1, alignItems: 'center', width: '100%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', width: '58%' }}>
                <div style={{ display: 'flex', fontSize: 84, fontWeight: 900, letterSpacing: -3, lineHeight: 1 }}>{lead.line}</div>
                <div style={{ display: 'flex', fontSize: 28, marginTop: 12 }}>{lead.label}</div>
                {view.locked ? (
                  <div style={{ display: 'flex', fontSize: 22, color: GRAPHITE, marginTop: 12 }}>{`Rule-based grade (scoring v1, locked): ${view.locked}`}</div>
                ) : null}
              </div>
              <div style={{ display: 'flex', width: '42%', justifyContent: 'center' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: stamp, backgroundColor: PAPER, borderRadius: 28, padding: '16px 56px 20px' }}>
                  <div style={{ display: 'flex', fontSize: 22, color: GRAPHITE }}>Graded</div>
                  <div style={{ display: 'flex', fontSize: 150, fontWeight: 900, lineHeight: 0.95 }}>{lead.grade}</div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', borderTop: `1px solid ${RULE}`, paddingTop: 18, fontSize: 22, color: GRAPHITE, fontFamily: MONO }}>
              <div style={{ display: 'flex' }}>{view.countsLine}</div>
              <div style={{ display: 'flex' }}>{siteHost()}</div>
            </div>
          </div>
        </div>
      ),
      { ...size }
    );
  } catch {
    return new ImageResponse(<Generic note={siteHost() || undefined} />, { ...size });
  }
}
