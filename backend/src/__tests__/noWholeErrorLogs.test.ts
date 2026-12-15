import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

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
