import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import versions from './content/versions.json'

/**
 * The changelog's two sources (server features 2, step 3): product changes from a committed markdown file, and the scoring, expected-cost and
 * measurement versions from `content/versions.json`, whose hashes `changelog.test.tsx` checks against the version files themselves (a new
 * version file with no entry fails that test). Nothing here is computed in the browser; the page is rendered on the server.
 */
export interface VersionEntry {
  kind: 'scoring' | 'expected-cost' | 'measurement'
  id: string
  date: string
  title: string
  changed: string
  sha256: string
  source: string
}

export const VERSIONS: VersionEntry[] = versions as VersionEntry[]
export const PRODUCT_CHANGES: string = readFileSync(join(process.cwd(), 'app/changelog/content/PRODUCT.md'), 'utf8')

export const KIND_LABEL: Record<VersionEntry['kind'], string> = { scoring: 'Scoring', 'expected-cost': 'Expected cost', measurement: 'Measurement' }
