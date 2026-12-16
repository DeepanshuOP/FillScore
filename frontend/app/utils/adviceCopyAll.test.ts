import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import ts from 'typescript';
import { findAdviceTerms, findConnectiveTerms } from '../../../backend/src/constants/adviceTerms';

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

// The text a reader can be shown, taken from the syntax tree: the text of each JSX element (an {expression} inside it is a gap, not a
// break), string literals, and template literals without their placeholders. Comments and import paths are not text. A .md file is all text.
function visibleText(src: string, file: string): string[] {
  const out: string[] = [];
  if (file.endsWith('.md')) out.push(...src.split(/\n\s*\n/));
  else {
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
      if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
        out.push(n.children.map((c) => (ts.isJsxText(c) ? c.text : ' ')).join(''));
      } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && n.text.length >= 12) {
        out.push(n.text);
      } else if (ts.isTemplateExpression(n)) {
        out.push([n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(' '));
      }
      ts.forEachChild(n, visit);
    };
    visit(tree);
  }
  return out.map(s => s.replace(/\s+/g, ' ').trim()).filter(s => /[A-Za-z]{3}/.test(s) && !/^(use client|[./@#\w-]+\.(tsx?|css))$/.test(s));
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
  // Read since the scan uses the syntax tree (review finding 6): what a command prints when the setup worked, and a file validation error.
  'app/docs/content/mcp.md': ['should'],
  'app/lib/evidenceVerify.ts': ['must'],
};

// Causal terms that are not a claim about why an execution cost what it did, per file, each reviewed.
const ALLOWED_CAUSAL: Record<string, string[]> = {
  // How at-least-once delivery works ("... can arrive twice; a receiver therefore ..."): about our webhook protocol, not about a trade.
  'app/docs/webhooks/page.tsx': ['therefore'],
};

// A template literal's `${expression}` is code, not copy; a token with no space (a test id, a class name) is not a sentence.
const stripCode = (s: string) => s.replace(/\$\{[^}]*\}/g, '');
const isSentence = (s: string) => /\s/.test(s.trim());

// There is no term list for prediction wording: this file checks advice (with counterfactual) terms and causal connectives.
describe('no advice or causal wording anywhere under frontend/app', () => {
  it('finds the term lists working on a hand-built sentence (so the scan can fail)', () => {
    expect(findAdviceTerms('You should route flow to Bybit').length).toBeGreaterThan(0);
  });

  // Review of the Order 2026-12-16 commits, finding 6: the two forms of JSX text the first extractor never read.
  it('reads JSX text that starts on its own line', () => {
    const src = 'export const P = () => (\n  <p>\n    You should route flow to Bybit next time.\n  </p>\n)';
    expect(visibleText(src, 'x.tsx').some((t) => findAdviceTerms(t).length > 0)).toBe(true);
  });
  it('reads JSX text that is interrupted by an expression', () => {
    const src = 'export const P = ({ fee }: { fee: string }) => <p>You paid {fee} and you should switch to maker orders</p>';
    expect(visibleText(src, 'x.tsx').some((t) => findAdviceTerms(t).length > 0)).toBe(true);
  });
  it('does not read comments or import paths as copy', () => {
    const src = "// you should never see this\nimport x from 'you-should-not'\n/* must be ignored */\nexport const P = () => <p>{/* you should not be read */}Fills measured in January</p>";
    expect(visibleText(src, 'x.tsx').flatMap((t) => findAdviceTerms(t))).toEqual([]);
  });

  const files = sources(ROOT);
  it('reads a plausible number of files', () => { expect(files.length).toBeGreaterThan(100); });

  // Finding 7: causal wording lives in its own term list, which this file claimed to run and did not.
  it('every non-test source is free of causal wording', () => {
    const bad: string[] = [];
    for (const f of files) {
      const rel = relative(process.cwd(), f);
      const allowed = ALLOWED_CAUSAL[rel] ?? [];
      for (const raw of visibleText(readFileSync(f, 'utf8'), f)) {
        const t = stripCode(raw);
        if (!isSentence(t) || NOT_COPY.some(re => re.test(t))) continue;
        const hits = findConnectiveTerms(t).filter(h => !allowed.includes(h));
        if (hits.length) bad.push(`${rel}: "${t.replace(/\s+/g, ' ').slice(0, 160)}" -> ${JSON.stringify(hits)}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('every non-test source is clean', () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      const rel = relative(process.cwd(), f);
      const allowed = ALLOWED[rel] ?? [];
      for (const raw of visibleText(src, f)) {
        const t = stripCode(raw);
        if (!isSentence(t) || NOT_COPY.some(re => re.test(t))) continue;
        const hits = findAdviceTerms(t).filter(h => !allowed.includes(String(h)));
        if (hits.length) bad.push(`${rel}: "${t.slice(0, 110)}" -> ${JSON.stringify(hits)}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
