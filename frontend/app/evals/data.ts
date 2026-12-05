import invariants from './results/invariants.json'
import placeholders from './results/placeholder_compliance.json'
import ask from './results/ask_typed_claims.json'

/**
 * The three committed result files the page renders. They are copies of ml-service/evals/results/*.json (the site is built from
 * frontend/ alone), produced there by `python -m evals.export_results`; a test fails when a copy differs from its source. Nothing on the
 * page is computed here: the page prints what these files hold.
 */
interface Header { schema: number; id: string; title: string; command: string; source: string[]; date: string; dateBasis: string; caveats: string[] }
export interface InvariantRow { key: string; label: string; runs: number; invariantsPerRun: number; gatedViolations: number; evidenceCitedMisses: number; flaggedRules120: number; flaggedRules130: number }
export interface PlaceholderRow {
  arm: string; role: string; model: string; runs: number; outputs: number
  written: number; writtenPct: number | null; regenerated: number; regeneratedPct: number | null; fallback: number; fallbackPct: number | null
  numeralRedactions: number; claimRedactions: number
}
export interface AskRow { key: string; label: string; questions: number; written: number; degraded: number; schemaInvalid: number; callsMean: number | null }

export interface EvalResults {
  invariants: Header & {
    rows: InvariantRow[]; currentVersions: Record<string, string>; claimRulesMeasured: { flaggedRules120: string; flaggedRules130: string }
    madeUnder: { promptVersions: string[]; singlePromptVersions: string[]; claimRulesVersions: string[] }; recordingsTotal: number; recordingsAtCurrentPromptVersion: number
  }
  placeholders: Header & { rows: PlaceholderRow[]; runsCounted: number }
  ask: Header & {
    rows: AskRow[]; liveCallsUsed: number; liveCallCap: number
    madeUnder: { askPromptVersions: string[]; askClaimRulesVersions: string[]; account: string; models: string[] }; currentVersions: Record<string, string>
  }
}

export const RESULTS: EvalResults = { invariants, placeholders, ask } as EvalResults
