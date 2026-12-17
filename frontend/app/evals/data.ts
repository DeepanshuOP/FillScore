import invariants from './results/invariants.json'
import placeholders from './results/placeholder_compliance.json'
import ask from './results/ask_typed_claims.json'
import ragRetrieval from './results/rag_retrieval.json'
import ragAnswers from './results/rag_answers.json'
import ragMemory from './results/rag_memory.json'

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

/** "Ask the method" (F01): the three result files of the retrieval, the recorded live run and the memory measurement. Only the fields the page prints. */
export interface RagResults {
  retrieval: Header & { k: number; questions: number; chunks: number; recallAt1: number; recallAt3: number; recallAt5: number; mrr: number; missed: string[] }
  answers: Header & {
    questionSubset: string[]; liveCallsUsed: number; liveCallsCap: number; selectorCalls: number
    inScope: { questions: number; answered: number; answeredByModel: number; degraded: number; noAnswer: number; answerRate: number | null }
    goldHit: { of: number; hit: number; rate: number | null }
    outOfScope: { questions: number; refusedByRule: number; noAnswer: number; answeredWrongly: number; refusalRate: number | null }
    faithfulness: { sentencesShown: number; verbatimInSource: number; rate: number | null }
    judge: { judged: number; answers: number; partly: number; unrelated: number; missing: number; answersRate: number | null } | null
    ragPromptVersion: string; ragRulesVersion: string
  }
  memory: Header & {
    instanceLimitMb: number; withoutIndex: number; withPublicIndex: number; withEmbeddingModel: number | null; ruleBeforeMeasuring: string; vectorsShipped: boolean
    vectorsExperiment: Record<'bm25' | 'vectors' | 'hybrid_rrf', { recallAt5: number; mrr: number }>
  }
}
const h = (r: Header): Header => ({ schema: r.schema, id: r.id, title: r.title, command: r.command, source: r.source, date: r.date, dateBasis: r.dateBasis, caveats: r.caveats })
export const RAG: RagResults = {
  retrieval: { ...h(ragRetrieval as unknown as Header), k: ragRetrieval.k, questions: ragRetrieval.questions, chunks: ragRetrieval.chunks, recallAt1: ragRetrieval.recallAt1,
    recallAt3: ragRetrieval.recallAt3, recallAt5: ragRetrieval.recallAt5, mrr: ragRetrieval.mrr, missed: ragRetrieval.missed },
  answers: { ...h(ragAnswers as unknown as Header), questionSubset: [], liveCallsUsed: ragAnswers.liveCallsUsed, liveCallsCap: ragAnswers.liveCallsCap, selectorCalls: ragAnswers.selectorCalls,
    inScope: ragAnswers.inScope, goldHit: ragAnswers.goldHit, outOfScope: ragAnswers.outOfScope, faithfulness: ragAnswers.faithfulness, judge: ragAnswers.judge,
    ragPromptVersion: ragAnswers.ragPromptVersion, ragRulesVersion: ragAnswers.ragRulesVersion },
  memory: { ...h(ragMemory as unknown as Header), instanceLimitMb: ragMemory.instanceLimitMb, withoutIndex: ragMemory.withoutIndex, withPublicIndex: ragMemory.withPublicIndex,
    withEmbeddingModel: ragMemory.withEmbeddingModel, ruleBeforeMeasuring: ragMemory.ruleBeforeMeasuring, vectorsShipped: ragMemory.vectorsShipped,
    vectorsExperiment: { bm25: pickM(ragMemory.vectorsExperiment.bm25), vectors: pickM(ragMemory.vectorsExperiment.vectors), hybrid_rrf: pickM(ragMemory.vectorsExperiment.hybrid_rrf) } },
}
function pickM(x: { recallAt5: number; mrr: number }) { return { recallAt5: x.recallAt5, mrr: x.mrr } }

export const RESULTS: EvalResults = { invariants, placeholders, ask } as EvalResults
