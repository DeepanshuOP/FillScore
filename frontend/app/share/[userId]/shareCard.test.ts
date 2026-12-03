// Live-site fixes, step 2 (2026-12-03). The public score card, its page title, its share image and its share-link text are one object:
// shareCardView(served). Hand values: measured score 93.40556873724222 formats as "A, 93.4 of 100"; the locked v1 value 84.80888516669383
// as "B, 84.8"; the counts are the served 245 orders and 607 fills; the maker ratio 0.4 is "40%".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shareCardView, type ShareCardData } from './shareCard';

const served = (over: Partial<ShareCardData> = {}): ShareCardData => ({
  measured: { grade: 'A', score: 93.40556873724222, scoringVersion: 'v2.3.0' },
  locked: { grade: 'B', score: 84.80888516669383 },
  counts: { orders: 245, fills: 607 },
  makerRatio: 0.4, period: 'Jan 1 - Jan 31, 2024', exchange: 'BINANCE', dataSource: 'synthetic-demo', ...over,
});

describe('shareCardView', () => {
  it('formats the measured grade as "A, 93.4 of 100" and the locked v1 grade as "B, 84.8"', () => {
    const v = shareCardView(served());
    expect(v.lead).toEqual({ line: 'A, 93.4 of 100', label: 'Measured grade (scoring v2.3.0)', grade: 'A' });
    expect(v.locked).toBe('B, 84.8');
  });

  it('title, description, card and share text all carry the same grade line', () => {
    const v = shareCardView(served());
    expect(v.title).toBe('FillScore score card: A, 93.4 of 100');
    expect(v.title).toContain(v.lead!.line);
    expect(v.description).toContain(v.lead!.line);
    expect(v.shareText).toContain(v.lead!.line);
    expect(v.shareTitle).toBe(v.title);
  });

  it('no text of the card carries a number with more than one decimal', () => {
    const v = shareCardView(served());
    const all = [v.title, v.description, v.shareText, v.lead!.line, v.locked, ...v.rows.flatMap((r) => [r.label, r.value])].join(' | ');
    expect(all).not.toMatch(/\d\.\d{2,}/);
    expect(all).toContain('93.4');
    expect(all).not.toContain('93.40');
  });

  it('counts are orders and fills from the served counts; no "Trades", "Avg slippage" or "Best symbol"', () => {
    const v = shareCardView(served());
    expect(v.rows).toEqual([
      { label: 'Orders', value: '245' }, { label: 'Fills', value: '607' }, { label: 'Maker share of fills', value: '40%' },
      { label: 'Venue', value: 'BINANCE' }, { label: 'Period', value: 'Jan 1 - Jan 31, 2024' },
    ]);
    expect(v.description).toContain('245 orders and 607 fills');
    expect(v.shareText).toContain('245 orders and 607 fills');
    const text = JSON.stringify(v);
    for (const bad of ['Trades', 'Avg slippage', 'Best symbol', 'slippage', 'best', 'prints', 'tape']) expect(text).not.toMatch(new RegExp(bad, 'i'));
  });

  it('says 1 order and 1 fill in the singular', () => {
    expect(shareCardView(served({ counts: { orders: 1, fills: 1 } })).shareText).toContain('1 order and 1 fill');
  });

  it('keeps the provenance line of the data source', () => {
    expect(shareCardView(served()).provenance).toBe('Synthetic trader, real prices');
    expect(shareCardView(served({ dataSource: 'real-user' })).provenance).toBe('Your exchange data');
  });

  it('without a measured grade the locked v1 grade leads, named as such', () => {
    const v = shareCardView(served({ measured: null }));
    expect(v.lead).toEqual({ line: 'B, 84.8 of 100', label: 'Rule-based grade (scoring v1, locked)', grade: 'B' });
    expect(v.title).toBe('FillScore score card: B, 84.8 of 100');
    expect(v.locked).toBeNull();       // not printed twice
  });

  it('with no grade at all it says "insufficient data" and never invents one', () => {
    const v = shareCardView(served({ measured: null, locked: null }));
    expect(v.lead).toBeNull();
    expect(v.title).toBe('FillScore score card');
    expect(v.shareText).not.toMatch(/\bof 100\b/);
    expect(v.leadMissing).toBe('Insufficient data: no grade has been computed for this account.');
  });

  it('no maker ratio is "insufficient data", never 0%', () => {
    expect(shareCardView(served({ makerRatio: null })).rows.find((r) => r.label === 'Maker share of fills')?.value).toBe('insufficient data');
  });
});

describe('the page, the image and the share buttons read the one view', () => {
  const read = (f: string) => readFileSync(join(__dirname, f), 'utf8');
  for (const file of ['page.tsx', 'opengraph-image.tsx', 'ShareButtons.tsx']) {
    it(`${file} does not format a grade or score itself, nor read the v1 per-trade fields`, () => {
      const src = read(file);
      for (const bad of ['topStats', 'data.score', 'data.grade', 'lead.score', 'toFixed', 'Math.round', 'avgSlippage', 'bestSymbol', 'tradesAnalysed', '/100']) {
        expect(src, `${file} contains ${bad}`).not.toContain(bad);
      }
    });
  }
});
