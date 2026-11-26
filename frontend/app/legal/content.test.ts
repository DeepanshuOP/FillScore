import { describe, it, expect } from 'vitest';
import { TERMS_SECTIONS, PRIVACY_SECTIONS, LEGAL_UPDATED, contactLine } from './content';

const allText = (sections: { heading: string; body: string[] }[]) =>
  sections.flatMap(s => [s.heading, ...s.body]).join('\n');

describe('legal content', () => {
  it('has unique section ids so the pages can anchor to them', () => {
    for (const sections of [TERMS_SECTIONS, PRIVACY_SECTIONS]) {
      const ids = sections.map(s => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every(id => /^[a-z-]+$/.test(id))).toBe(true);
    }
  });

  it('has a plain ISO last-updated date', () => {
    expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('ships no placeholders', () => {
    for (const sections of [TERMS_SECTIONS, PRIVACY_SECTIONS]) {
      expect(allText(sections)).not.toMatch(/TODO|TBD|lorem|\[[A-Za-z ]+\]|YOURDOMAIN/i);
    }
  });

  it('terms keep the product boundary: past execution only, never advice', () => {
    const text = allText(TERMS_SECTIONS).toLowerCase();
    expect(text).toContain('not financial advice');
    expect(text).toMatch(/past|historical/);
    expect(text).toContain('read-only');
    expect(text).toMatch(/does not (place|execute)/);
  });

  it('privacy policy names the data actually handled', () => {
    const text = allText(PRIVACY_SECTIONS).toLowerCase();
    for (const term of ['email', 'api key', 'aes-256-gcm', 'trade history', 'cookie', 'groq', 'delete']) {
      expect(text).toContain(term);
    }
  });

  it('privacy policy says what is and is not sent to the language model', () => {
    const text = allText(PRIVACY_SECTIONS).toLowerCase();
    expect(text).toMatch(/aggregate/);
    expect(text).toMatch(/never (sent|include)|not sent|no api keys|no identifiers, api keys/);
  });

  it('contactLine uses the configured address, else points at the issue tracker', () => {
    expect(contactLine('help@example.org')).toContain('help@example.org');
    expect(contactLine(undefined)).toMatch(/issue/i);
    expect(contactLine('')).toMatch(/issue/i);
  });
  it('discloses the LLM providers, de-identification and free-tier training use (1c.8)', () => {
    const ai = PRIVACY_SECTIONS.find(s => s.id === 'ai-processing');
    expect(ai).toBeDefined();
    const text = ai!.body.join(' ');
    expect(text).toContain('aggregate, de-identified execution statistics');
    expect(text).toContain('Groq');
    expect(text).toContain('Google Gemini');
    expect(text).toMatch(/No identifiers, API keys, .*notes are sent/);
    expect(text).toContain('free tiers that may use submitted content to improve their models');
  });
});

// Deepanshu's decision (a), orders of 2026-11-26 (step 7): the not-financial-advice section states the legal line in his words and no longer
// says the analysis "suggests a different way of executing". The sentences after it (markets change, own decisions) are unchanged.
describe('legal content: the legal line', () => {
  const text = allText(TERMS_SECTIONS);
  it('says what FillScore describes and that it does not suggest how to trade', () => {
    expect(text).toContain('FillScore describes how past orders were executed; it does not suggest how to trade.');
  });
  it('no longer says the analysis suggests a different way of executing', () => {
    expect(text).not.toContain('Where the analysis suggests');
    expect(text).not.toContain('different way of executing');
  });
  it('keeps the two sentences that follow it', () => {
    expect(text).toContain('Markets change, and past execution quality does not predict future results. You are responsible for your own trading decisions.');
  });
});

// Design v5 order of 2026-11-26, step 2: the legal pages use the product's word, "AI review", not "Agent Council". Only the name
// changed; the sentences keep their meaning (past execution, not advice; what is sent to the model providers).
describe('legal content: the product word', () => {
  const text = allText(TERMS_SECTIONS) + '\n' + allText(PRIVACY_SECTIONS);
  it('no sentence says "Council"', () => {
    expect(text).not.toMatch(/Council/);
  });
  it('the three renamed sentences say "AI review" and keep their meaning', () => {
    expect(text).toContain('anything written by the AI review are descriptions of past execution. They are not financial advice');
    expect(text).toContain('score them against market data, show you the results, and run the AI review on your behalf');
    expect(text).toContain('When you run the AI review, aggregate, de-identified execution statistics');
  });
});
