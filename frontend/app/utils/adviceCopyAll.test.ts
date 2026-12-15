import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { findAdviceTerms } from '../../../backend/src/constants/adviceTerms';

// Audit 2.3 (order of 2026-12-16): the older scan (adviceCopy.test.ts) reads a fixed list of files. This one reads EVERY
// non-test source under frontend/app, so a page that is not on that list (landing, how-it-works, docs, settings, legal,
// status, login, signup, onboarding, check) cannot carry advice, prediction or causal wording unseen.
// Excluded on purpose: tests, the dev-only design lab (404 in production), generated files, and content that quotes
// the banned words in order to forbid them (the term lists themselves).
const ROOT = join(process.cwd(), 'app');
const SKIP_DIR = new Set(['design-lab', 'node_modules', 'fonts']);

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIR.has(name)) out.push(...sources(p)); continue; }
    if (!/\.(tsx|ts|md)$/.test(name) || /\.test\.|\.d\.ts$/.test(name)) continue;
    out.push(p);
  }
  return out;
}

function visibleText(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/>([^<>{}\n][^<>{}]*)</g)) out.push(m[1]);
  for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n]){12,})\1/g)) out.push(m[2]);
  return out.map(s => s.trim()).filter(s => /[A-Za-z]{3}/.test(s) && !/^(use client|[./@#\w-]+\.(tsx?|css))$/.test(s));
}

// A line that is code, not copy, and happens to contain a term (an import path, a CSS class, a regular expression source).
const NOT_COPY = [/^import /, /className=/, /\bnew RegExp\(/];

// Files where a term is not advice about trading, with the reason. Each entry allows only the listed terms in that file.
//  legal/content.ts: the terms of use. They say what the user must do about their own key and account, and they state that
//    scores "are not a recommendation" (the word appears in the negation).
//  lib/webhooks.ts, utils/errorMapping.ts: form validation rules ("The address must start with https://").
//  context/AuthContext.tsx, components/appshell/shellContext.tsx: developer errors thrown on a coding mistake, never rendered.
const ALLOWED: Record<string, string[]> = {
  'app/legal/content.ts': ['must', 'should', 'recommendation'],
  'app/lib/webhooks.ts': ['must'],
  'app/utils/errorMapping.ts': ['must'],
  'app/context/AuthContext.tsx': ['must'],
  'app/components/appshell/shellContext.tsx': ['must'],
};

// A template literal's `${expression}` is code, not copy; a token with no space (a test id, a class name) is not a sentence.
const stripCode = (s: string) => s.replace(/\$\{[^}]*\}/g, '');
const isSentence = (s: string) => /\s/.test(s.trim());

describe('no advice, prediction or causal wording anywhere under frontend/app', () => {
  it('finds the term lists working on a hand-built sentence (so the scan can fail)', () => {
    expect(findAdviceTerms('You should route flow to Bybit').length).toBeGreaterThan(0);
  });

  const files = sources(ROOT);
  it('reads a plausible number of files', () => { expect(files.length).toBeGreaterThan(100); });

  it('every non-test source is clean', () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      const rel = relative(process.cwd(), f);
      const allowed = ALLOWED[rel] ?? [];
      for (const raw of visibleText(src)) {
        const t = stripCode(raw);
        if (!isSentence(t) || NOT_COPY.some(re => re.test(t))) continue;
        const hits = findAdviceTerms(t).filter(h => !allowed.includes(String(h)));
        if (hits.length) bad.push(`${rel}: "${t.slice(0, 110)}" -> ${JSON.stringify(hits)}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
