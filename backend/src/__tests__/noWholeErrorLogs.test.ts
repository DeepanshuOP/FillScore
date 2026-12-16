import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

// ASVS V7.1 (log content) and invariant I3 (a secret is never logged): a route or service that logs a whole caught error can
// print whatever that error carries (an HTTP client error keeps its request headers; a validation error keeps the submitted
// value). The convention in this code base is to log the error NAME only: `(error as Error)?.name`.
// This test reads the source of every route and service and fails on a console call that passes a bare caught variable
// (error, err, e, retryError) as an argument. A bare variable is the whole object.
const ROOT = path.resolve(__dirname, '..');
const DIRS = ['routes', 'services', 'middleware', 'jobs', 'webhooks'];
const CALL = /console\.(error|warn|log)\(([^;]*)\)/g;
const BARE = /(,\s*|\()\s*(error|err|e|retryError)\s*\)\s*;?$/;

function files(dir: string): string[] {
    const out: string[] = [];
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        if (f.name === '__tests__' || f.name === 'node_modules') continue;
        const p = path.join(dir, f.name);
        if (f.isDirectory()) out.push(...files(p));
        else if (f.name.endsWith('.ts') && !f.name.endsWith('.test.ts')) out.push(p);
    }
    return out;
}

// Review finding 8 and 9: the line pattern above misses a caught error that is not the last thing on its line, one with another name,
// and `error.message` (a driver's message can carry stored values or a connection string). This second check parses each file and
// looks at the arguments of every console call, template placeholders included.
const ERROR_NAME = /^(e|err|error|reason|cause|\w*(Err|Error))$/;

function unsafeLogs(source: string): string[] {
    const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
    const bare = (n: ts.Node): ts.Node => (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) ? bare(n.expression) : n);
    const isError = (n: ts.Node) => { const b = bare(n); return ts.isIdentifier(b) && ERROR_NAME.test(b.text); };
    const unsafe = (n: ts.Node): boolean => {
        const b = bare(n);
        if (isError(b)) return true;
        if (ts.isPropertyAccessExpression(b)) return (b.name.text === 'message' || b.name.text === 'stack') && /\b(e|err|error|reason|cause|\w*(Err|Error))\b/.test(b.expression.getText(file));
        if (ts.isTemplateExpression(b)) return b.templateSpans.some((s) => unsafe(s.expression));
        if (ts.isConditionalExpression(b)) return unsafe(b.whenTrue) || unsafe(b.whenFalse);
        if (ts.isBinaryExpression(b)) return unsafe(b.left) || unsafe(b.right);
        if (ts.isCallExpression(b) && ts.isIdentifier(b.expression) && b.expression.text === 'String') return b.arguments.some(unsafe);
        return false;
    };
    const out: string[] = [];
    const visit = (n: ts.Node) => {
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText(file) === 'console'
            && ['error', 'warn', 'log'].includes(n.expression.name.text) && n.arguments.some(unsafe)) {
            out.push(`${file.getLineAndCharacterOfPosition(n.getStart()).line + 1}: ${n.getText(file)}`);
        }
        ts.forEachChild(n, visit);
    };
    visit(file);
    return out;
}

describe('no console call carries a caught error or its message', () => {
    const BAD = [
        ".catch(e => console.error('x', e));",
        "catch_(function () { console.error('x', e); });",
        "console.error('x', error, id);",
        "console.error('x', syncErr);",
        "console.error('x', err); // note",
        "console.error('[SyncJob] failed:', e?.message);",
        "console.error(`failed: ${e?.message ?? e}`);",
        "console.error(`failed (${e instanceof Error ? e.message : 'error'})`);",
        "console.error('x', (error as Error).stack);",
    ];
    for (const line of BAD) it(`catches: ${line}`, () => { expect(unsafeLogs(line)).toHaveLength(1); });
    for (const line of ["console.error('x', (error as Error)?.name);", "console.error('x', error?.name);", "console.log(`connected to ${host}`);", "console.error(`status=${response.status}`);"]) {
        it(`passes: ${line}`, () => { expect(unsafeLogs(line)).toEqual([]); });
    }
    it('holds for routes, services, middleware, jobs, webhooks, config and observability', () => {
        const bad: string[] = [];
        for (const d of [...DIRS, 'config', 'observability']) {
            for (const f of files(path.join(ROOT, d))) bad.push(...unsafeLogs(fs.readFileSync(f, 'utf8')).map((b) => `${path.relative(ROOT, f)}:${b}`));
        }
        expect(bad, bad.join('\n')).toEqual([]);
    });
});

describe('no console call passes a whole caught error', () => {
    it('the pattern catches the bad form and lets the good form pass (hand-built lines)', () => {
        expect(BARE.test("console.error('Error generating audit:', error);")).toBe(true);
        expect(BARE.test("console.error('x', err)")).toBe(true);
        expect(BARE.test("console.error('Error generating audit:', (error as Error)?.name);")).toBe(false);
        expect(BARE.test("console.error('x', error?.name);")).toBe(false);
    });

    it('routes, services, middleware, jobs and webhooks log names, not objects', () => {
        const bad: string[] = [];
        for (const d of DIRS) {
            for (const f of files(path.join(ROOT, d))) {
                const lines = fs.readFileSync(f, 'utf8').split('\n');
                lines.forEach((line, i) => {
                    if (/console\.(error|warn|log)\(/.test(line) && BARE.test(line.trim())) bad.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
                });
            }
        }
        expect(bad, bad.join('\n')).toEqual([]);
    });
});
