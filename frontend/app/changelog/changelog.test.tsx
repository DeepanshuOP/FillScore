// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { findAdviceTerms, findConnectiveTerms } from '../../../backend/src/constants/adviceTerms'
import { FOOTER_COLUMNS } from '../components/SiteFooter'
import { VERSIONS, PRODUCT_CHANGES, type VersionEntry } from './changelogData'
import { ChangelogBody } from './ChangelogBody'

/**
 * Server features 2, step 3. The changelog's version table is checked against the repository itself: every version file under
 * ml-service/scoring_v2/versions and ml-service/expected_cost/versions has an entry (so a new version file with no entry fails here), the
 * entry's hash is the SHA-256 of that file's bytes (the same hash the stamp and the signed report print), no entry names a file that is
 * not there, and the measurement entry hashes the generated measurement document. Hand values: the repository holds four scoring version
 * files (v2.0.0 to v2.3.0) and one expected-cost file (ec1.0.0), plus the measurement document 1.0.0: 6 entries.
 */
const REPO = resolve(process.cwd(), '..')
const sha = (path: string) => createHash('sha256').update(readFileSync(join(REPO, path))).digest('hex')
const filesOf = (dir: string) => readdirSync(join(REPO, dir)).filter((f) => f.endsWith('.json')).sort()

describe('changelog versions', () => {
  it('has an entry for every scoring version file, with the SHA-256 of that file', () => {
    const files = filesOf('ml-service/scoring_v2/versions')
    expect(files.length).toBeGreaterThanOrEqual(4)
    for (const f of files) {
      const id = f.replace(/\.json$/, '')
      const e = VERSIONS.find((v) => v.kind === 'scoring' && v.id === id)
      expect(e, `scoring version ${id} has no changelog entry`).toBeDefined()
      expect(e!.sha256, id).toBe(sha(`ml-service/scoring_v2/versions/${f}`))
      expect(e!.source, id).toBe(`ml-service/scoring_v2/versions/${f}`)
    }
  })

  it('has an entry for every expected-cost version file, with the SHA-256 of that file', () => {
    for (const f of filesOf('ml-service/expected_cost/versions')) {
      const id = f.replace(/\.json$/, '')
      const e = VERSIONS.find((v) => v.kind === 'expected-cost' && v.id === id)
      expect(e, `expected-cost version ${id} has no changelog entry`).toBeDefined()
      expect(e!.sha256, id).toBe(sha(`ml-service/expected_cost/versions/${f}`))
    }
  })

  it('has the measurement entry, hashing the generated measurement document', () => {
    const e = VERSIONS.find((v) => v.kind === 'measurement')!
    expect(e.id).toBe('1.0.0')
    expect(e.source).toBe('docs/methodology/measurement-v1.0.0.md')
    expect(e.sha256).toBe(sha(e.source))
  })

  it('names no file that is not in the repository, repeats no version, and counts 6 entries today', () => {
    for (const v of VERSIONS) expect(existsSync(join(REPO, v.source)), `${v.id}: ${v.source}`).toBe(true)
    expect(new Set(VERSIONS.map((v) => `${v.kind}:${v.id}`)).size).toBe(VERSIONS.length)
    expect(VERSIONS).toHaveLength(6)
  })

  it('gives each entry a real date, a sentence of what changed and a 64-hex hash; newest first within a kind', () => {
    for (const v of VERSIONS as VersionEntry[]) {
      expect(v.date, v.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(v.date)), v.id).toBe(false)
      expect(v.changed.length, v.id).toBeGreaterThan(40)
      expect(v.sha256, v.id).toMatch(/^[0-9a-f]{64}$/)
    }
    const scoring = VERSIONS.filter((v) => v.kind === 'scoring').map((v) => v.id)
    expect(scoring).toEqual(['v2.3.0', 'v2.2.0', 'v2.1.0', 'v2.0.0'])
  })
})

describe('the changelog page body', () => {
  const html = renderToStaticMarkup(<ChangelogBody />)
  it('prints every version id and its full hash, and the product changes as dated entries', () => {
    for (const v of VERSIONS) { expect(html).toContain(v.id); expect(html).toContain(v.sha256) }
    expect(PRODUCT_CHANGES).toMatch(/^## 2026-12-03/m)
    expect(html).toContain('Product changes')
    expect(html).toContain('Scoring and measurement versions')
  })
  it('says out loud that a published grade does not change under its version', () => {
    expect(html).toMatch(/does not change/i)
  })
  it('has no advice, counterfactual or causal wording', () => {
    const text = JSON.stringify(VERSIONS) + PRODUCT_CHANGES
    expect(findAdviceTerms(text)).toEqual([])
    expect(findConnectiveTerms(text)).toEqual([])
  })
})

describe('links to the changelog', () => {
  it('the footer links to /changelog', () => {
    expect(FOOTER_COLUMNS.flatMap((c) => c.links).some(([href]) => href === '/changelog')).toBe(true)
  })
  it('Settings > About links to /changelog', () => {
    expect(readFileSync(join(process.cwd(), 'app/settings/SettingsPage.tsx'), 'utf8')).toContain('href="/changelog"')
  })
})
