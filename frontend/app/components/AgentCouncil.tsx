"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { cn } from "../../lib/utils";
import { waitForHealthy } from "../utils/serviceWarmup";
import { track } from "../lib/track";
import { CouncilStreamError, readCouncilStream } from "../utils/councilStream";
import {
  councilMaintenanceMessage,
  councilErrorMessage,
  auditModeLabel,
  quickOffer,
  councilOfflineMessage,
  councilVerdictView,
  flagText,
  councilScopeLabel,
  councilScopeStatement,
  parseCouncilScope,
  type CouncilScope,
  verdictCardsFromResult,
  agentLabel,
  ratingWords,
  alphaModelLabelNote,
  parseBenchmarkLine,
  alphaBenchmarkNote,
  placedFigure,
  COUNCIL_DISCLAIMER,
  RECORDED_RUN_LABEL,
  type CouncilAgentCard as AgentCard,
} from "../utils/councilStatus";
import {
  groundingLine,
  verificationLine,
  splitFindings,
  noFindingsLine,
  notComputableLine,
  type CouncilFinding,
  type CouncilObservation,
  type CouncilGrounding,
  type CouncilVerification,
} from "../utils/councilFindings";
import { formatUsd, formatSignedBps } from "../ui/format";
import { Card, Skeleton } from "../ui/blocks";
import { MarginNote } from "../ui/MarginNote";
import { plainFieldName } from "./fieldNames";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import { Disclosure } from "../ui/Disclosure";
import { EmptyState } from "../ui/EmptyState";
import { ValueState } from "../ui/ValueState";
import { ModelText, RecordedBenchmark } from "./ModelText";

// ── Types ─────────────────────────────────────────────────────────────────────
interface SynthesisResult {
  headline: string;
  overallRating: string | null;
  findings?: CouncilFinding[];
  observations?: CouncilObservation[];
  estimatedMonthlyCostUSD: number;
  scope?: string;
  degraded?: boolean;
  degraded_reasons?: string[];
}

interface DebateResult {
  prosecution_summary: string;
  defense_summary: string;
  key_dispute: string;
  round_count: number;
  claim_count: number;
}

// One stream event's data. Each event type carries only some of these fields; every read below is defensive.
type StreamPayload = {
  agent?: string;
  rating?: string;
  severity?: string;
  flags?: string[];
  failed?: boolean;
  code?: string;
  quick_available?: boolean;
  mode?: string;
  verification?: CouncilVerification | null;
  grounding?: CouncilGrounding | null;
  synthesis?: SynthesisResult;
  degraded?: boolean;
  degraded_reasons?: string[];
  totalLatencyMs?: number;
  cached?: boolean;
  debate_transcript?: (Omit<DebateResult, "claim_count"> & { claims?: unknown[] }) | null;
  tradeContext?: { trade_count?: number };
};

const AGENT_ORDER = ["liquidity_scout", "alpha_architect", "risk_auditor", "fee_optimizer"];

const ASSESSMENT_HEADING = "Explanation (language model; every number was checked against the audit)";


const UNIT_WORD: Record<string, string> = { bps: "bps", "%": "percent", USD: "USD", count: "count" };

/**
 * The values a note cites, as ledger lines: the audit field, the value as the audit rendered it, its unit. The server
 * traces them (citedValues, ml-service agents/cited_values.py); the browser only prints them. A run that predates the
 * trace keeps the recorded count; a note whose numerals could not all be traced says so instead of listing a part.
 */
function CitedValues({ card }: { card: AgentCard }) {
  const [open, setOpen] = useState(false);   // a printed fold (design v3.1): the lines stay in the document, closed by default
  const c = card.cited;
  if (!c) return card.valuesCited === null ? null : <p className="text-[12px]">{`${card.valuesCited} ${card.valuesCited === 1 ? "value" : "values"} cited`}</p>;
  if (!c.complete) return <ValueState state="not-computed" label="Cited values" reason="the values in this note could not be traced to the audit fields" />;
  if (c.lines.length === 0) return <p className="text-[12px]">No values cited.</p>;
  return (
    <div data-testid="council-cited">
      <div className="flex items-center gap-1.5 text-[13px] leading-4 text-ui-graphite">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="min-h-6 border-b border-dashed border-ui-edge pointer-coarse:min-h-11">
          <span aria-hidden="true">{open ? "−" : "+"}</span> Figures cited from the audit ({c.lines.length})
        </button>
        <MarginNote label="the audit fields">
          <p>Each line was read from a stored audit field:</p>
          <ul className="mt-1 space-y-0.5">
            {c.lines.map((ln, i) => <li key={`${ln.value}:${i}`} className="[overflow-wrap:anywhere]">{plainFieldName(ln.fields[0])}: <code className="font-mono text-[12px]">{ln.fields.join(", ")}</code></li>)}
          </ul>
        </MarginNote>
      </div>
      <dl className="mt-1 border-t border-ui-ink" hidden={!open}>
        {c.lines.map((ln, i) => (
          <div key={`${ln.value}:${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-dashed border-ui-rule py-1">
            <dt className="min-w-0 text-[12px] text-ui-graphite [overflow-wrap:anywhere]">
              {plainFieldName(ln.fields[0])}{ln.fields.length > 1 ? <span>{` and ${ln.fields.length - 1} more with this value`}</span> : null}
            </dt>
            <dd className="text-right whitespace-nowrap text-ui-ink">{(() => {
              // the round-to-zero rule: a figure the server traced in the old form ">-0.01 bps" prints as "0.00 bps", the form sent in its title
              const fig = placedFigure(ln.value);
              return <span title={fig.title}>{fig.text}</span>;
            })()}{UNIT_WORD[ln.unit] && !ln.value.includes(ln.unit) && !(ln.unit === "USD" && ln.value.includes("$")) ? <span className="text-ui-graphite"> {UNIT_WORD[ln.unit]}</span> : null}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// Design v2 segmented control (same pattern as the Rankings view), with a disabled state for a running audit.
function Segmented<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-full border border-ui-edge p-[3px] text-[13px]">
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => onChange(k)}
          className={cn("h-7 rounded-full px-3 font-medium disabled:cursor-not-allowed disabled:opacity-60", value === k ? "bg-ui-ink text-ui-surface" : "text-ui-graphite hover:text-ui-ink")}>{text}</button>
      ))}
    </div>
  );
}

const FADE = { duration: 0.2, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };

// ── Component ────────────────────────────────────────────────────────────────────
export default function AgentCouncil({
  userId,
  symbol = "BTCUSDT",
  mlBaseUrl = "http://localhost:8000",
  accessToken,
}: {
  userId?: string;
  symbol?: string;
  mlBaseUrl?: string;
  accessToken?: string | null;
}) {
  // M3 §3: Quick (one model call) is the default; Deep (the 9-call Council) is opt-in and budgeted. A demo account is never
  // run live: it shows its recorded Deep audit, so it has no toggle.
  const fade = useReducedMotion() ? { duration: 0 } : FADE;   // reduced motion: the status text changes at once (design v5 step 4)
  const [mode, setMode] = useState<"quick" | "deep">("quick");
  const [resultMode, setResultMode] = useState<"quick" | "deep" | null>(null);
  const [modeLabel, setModeLabel] = useState<string | null>(null);
  const [offerQuick, setOfferQuick] = useState(false);
  const [cards, setCards] = useState<Record<string, AgentCard>>({});
  const [activeAgent, setActiveAgent] = useState<string | null>(null);
  const [synthesis, setSynthesis] = useState<SynthesisResult | null>(null);
  const [grounding, setGrounding] = useState<CouncilGrounding | null>(null);
  const [verification, setVerification] = useState<CouncilVerification | null>(null);
  const [debate, setDebate] = useState<DebateResult | null>(null);
  const [debateRunning, setDebateRunning] = useState(false);
  const [totalLatencyMs, setTotalLatencyMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [waking, setWaking] = useState(false);
  const [cached, setCached] = useState(false);
  const [tradeCount, setTradeCount] = useState<number | null>(null);
  const [benchmarkLine, setBenchmarkLine] = useState<string | null>(null);   // the server's benchmark sentence (the `cited_values` event)
  const [scope, setScope] = useState<CouncilScope | null>(null);   // served fill counts (the `scope` event); null until sent
  const [error, setError] = useState<string | null>(null);

  // Free hosting puts the service to sleep; ping it as soon as the panel mounts so it is
  // already waking while the user reads the dashboard.
  useEffect(() => {
    if (!userId) fetch(`${mlBaseUrl}/health`).catch(() => {});   // a demo's review is stored: nothing to wake
  }, [mlBaseUrl, userId]);

  const cited = useRef<unknown>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);   // leaving the page ends the read and any resume
  const reset = useCallback(() => {
    cited.current = null;
    setBenchmarkLine(null);
    setResultMode(null);
    setModeLabel(null);
    setOfferQuick(false);
    setCards({});
    setActiveAgent(null);
    setSynthesis(null);
    setGrounding(null);
    setVerification(null);
    setDebate(null);
    setDebateRunning(false);
    setTotalLatencyMs(null);
    setCached(false);
    setError(null);
  }, []);

  const handleEvent = useCallback((eventType: string, payload: StreamPayload) => {
    if (eventType === "agent_start") {
      const agent = payload.agent as string;
      setActiveAgent(agent);
      if (AGENT_ORDER.includes(agent)) {
        setCards((prev) => ({
          ...prev,
          [agent]: {
            agent,
            rating: "",
            valuesCited: null,
            severity: "MEDIUM",
            flags: [],
            status: "running",
            failed: false,
          },
        }));
      }
    } else if (eventType === "agent_done") {
      const agent = payload.agent as string;
      setActiveAgent(null);
      setCards((prev) => ({
        ...prev,
        [agent]: {
          agent,
          rating: payload.rating ?? "",
          valuesCited: null,
          severity: payload.severity ?? "MEDIUM",
          flags: payload.flags ?? [],
          status: "done",
          failed: Boolean(payload.failed),
        },
      }));
    } else if (eventType === "debate_started") {
      setDebateRunning(true);
    } else if (eventType === "debate_done") {
      // The live event carries text from before the claim check; the sanitized debate arrives with `complete`.
      setDebateRunning(false);
    } else if (eventType === "synthesis_done") {
      setSynthesis(payload as unknown as SynthesisResult);
    } else if (eventType === "gate_done") {
      setVerification(payload.verification ?? null);
      setGrounding(payload.grounding ?? null);
    } else if (eventType === "scope") {
      // 2026-11-22: which symbol this audit covers and how many of the account's fills that is (counts from the server).
      setScope(parseCouncilScope(payload));
    } else if (eventType === "cited_values") {
      // Design v3 fixes A7: the server's trace of each note's cited values, sent just before `complete`.
      cited.current = (payload as { citedValues?: unknown }).citedValues ?? null;
      setBenchmarkLine(parseBenchmarkLine(payload));
    } else if (eventType === "complete") {
      // The final event carries the whole result, identical to the non-stream endpoint. It is
      // the source of truth: every number on the panel is re-read from it.
      setCards(verdictCardsFromResult(cited.current ? { ...payload, citedValues: cited.current } : payload));
      setResultMode(payload.mode === "quick" ? "quick" : "deep");
      setModeLabel(userId ? null : auditModeLabel(payload));
      setSynthesis({
        ...(payload.synthesis as SynthesisResult),
        degraded: payload.degraded,
        degraded_reasons: payload.degraded_reasons ?? [],
      });
      setVerification(payload.verification ?? null);
      setGrounding(payload.grounding ?? null);
      setTotalLatencyMs(payload.totalLatencyMs ?? null);
      setCached(Boolean(payload.cached));
      if (payload.debate_transcript?.claims) {
        const d = payload.debate_transcript;
        setDebate({ ...d, claim_count: d.claims?.length ?? 0 });
      }
      setTradeCount(typeof payload.tradeContext?.trade_count === "number" ? payload.tradeContext.trade_count : null);
      setActiveAgent(null);
    } else if (eventType === "error") {
      setError(councilErrorMessage(payload.code, typeof payload.quick_available === "boolean" ? payload.quick_available : undefined));
      setOfferQuick(quickOffer(payload));
    }
  }, [userId]);

  const runAnalysis = useCallback(async (runMode: "quick" | "deep" = mode) => {
    if (running) return;
    reset();
    setRunning(true);
    if (!userId) track(runMode === "quick" ? "quick_audit" : "deep_audit");   // anonymous daily counter; demo views are not counted

    // A demo account's review was recorded once and the site stores it, so it opens without the ml-service. When it is not served from
    // here (the e2e run, a site without the stored answers) the ml-service is asked, as for any account.
    if (userId) {
      const stored = await fetch(`/demo-answers/review/${encodeURIComponent(userId)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (Array.isArray(stored)) {
        for (const e of stored as Array<{ event: string; data: StreamPayload }>) handleEvent(e.event, e.data);
        setRunning(false);
        return;
      }
    }

    // Verify ml-service is reachable before attempting stream
    const healthy = await waitForHealthy(`${mlBaseUrl}/health`, { onSlow: () => setWaking(true) });
    setWaking(false);
    if (!healthy) {
      setError(councilOfflineMessage(process.env.NODE_ENV !== 'production'));
      setRunning(false);
      return;
    }

    // SSE via fetch (EventSource cannot POST or send Authorization), with resume: a dropped connection continues from the
    // last event id (utils/councilStream.ts); the run is never started again.
    try {
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers["Authorization"] = `Bearer ${accessToken}`;
      }

      const body: { symbol: string; mode: string; userId?: string } = { symbol, mode: userId ? "deep" : runMode };
      if (userId) {
        body.userId = userId;
      }

      abortRef.current?.abort();
      const ctl = new AbortController();
      abortRef.current = ctl;
      await readCouncilStream({
        signal: ctl.signal,
        url: `${mlBaseUrl}/ml/agents/council/stream`,
        body,
        headers,
        userId,
        onEvent: (eventType, data) => handleEvent(eventType, data as StreamPayload),
      });
    } catch (e: unknown) {
      if (e instanceof CouncilStreamError && e.kind === "http" && e.status === 503) {
        setError(councilMaintenanceMessage(503, e.body));
      } else if (e instanceof CouncilStreamError && (e.kind === "gone" || e.kind === "resume_failed")) {
        setError(e.message);
      } else if (e instanceof CouncilStreamError) {
        setError(councilErrorMessage(undefined));
      } else {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("fetch") || msg.includes("refused") || msg.includes("network")) {
          setError(councilOfflineMessage(process.env.NODE_ENV !== 'production'));
        } else {
          setError(councilErrorMessage(undefined));
        }
      }
    } finally {
      setRunning(false);
    }
  }, [userId, symbol, mlBaseUrl, accessToken, running, mode, reset, handleEvent]);

  // Design v5 step 6 (orders of 2026-11-26): a demo account opens on its recorded run. Nothing is generated: the server serves the stored
  // run (when it matches the demo data) and the page reads it as soon as it opens. A signed-in account keeps "Start review".
  const autoRan = useRef(false);
  useEffect(() => {
    if (!userId || autoRan.current) return;
    autoRan.current = true;
    void runAnalysis();
  }, [userId, runAnalysis]);

  const view = synthesis ? councilVerdictView(synthesis) : null;
  const { findings, observations } = synthesis ? splitFindings(synthesis) : { findings: [], observations: [] };
  const showSpecialists = Boolean(userId) || (resultMode ?? mode) === "deep";
  // Orders of 2026-12-03, step 1: a demo account's page is reading its recorded run from the moment it opens. Until the run, or an error, is
  // in, the specialist cards are skeletons and the page says it is loading: "Idle" and "Waiting for the run" would describe a run that is not coming.
  const loadingRecorded = Boolean(userId) && !error && !synthesis;

  const runButton = (
    <Button onClick={() => runAnalysis()} loading={running}>
      {running ? "Reviewing" : "Start review"}
    </Button>
  );
  // a demo has no Start review: the label says the run is recorded; only a failed read offers a retry
  const demoAction = error
    ? <Button variant="secondary" onClick={() => runAnalysis()} loading={running}>Try again</Button>
    : <span data-testid="recorded-run-label" className="inline-flex min-h-9 items-center rounded-lg bg-ui-overlay px-3 text-[14px] font-medium text-ui-ink">{RECORDED_RUN_LABEL}</span>;

  // design v5 (PROPOSAL §5, layout only): the summary card comes first, then the four sections, then the debate. The model's
  // text is unchanged and sits under its own language-model heading.
  return (
    <MotionConfig reducedMotion="user">{/* with the OS setting on, Motion drops transform and layout animation (moved here from the root providers, step 7) */}
    <section id="agent-council" className="flex min-w-0 flex-col gap-5">
      {/* App polish (2026-12-23): one line of scope and one action, then the answer. The page's own header already names the page. */}
      <div className="order-1 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-[68ch] text-[14px] leading-snug text-ui-graphite">
            <p data-testid="council-scope" className="text-[16px] font-semibold text-ui-ink">{councilScopeStatement(symbol, scope?.symbol === symbol ? scope : null)}.</p>
            <p className="mt-0.5">{COUNCIL_DISCLAIMER}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!userId && <Segmented label="Review length" value={mode} onChange={setMode} disabled={running} options={[["quick", "Short review (1 AI call)"], ["deep", "Full review (9 AI calls)"]]} />}
            {userId ? demoAction : runButton}
          </div>
        </div>
        <div className="flex flex-col gap-3 empty:hidden">
          {!userId && (
            <p data-testid="audit-mode" className="max-w-[68ch] text-[14px] leading-snug text-ui-graphite">
              {mode === "quick"
                ? "A short review is usually one AI call (a second one only when a replay check needs it). It is the default."
                : "A full review makes nine AI calls: four specialists and a debate. It uses nine times the budget of a short review."}
            </p>
          )}

          {modeLabel && <p data-testid="audit-mode-label" className="text-[13px] text-ui-graphite">{modeLabel}</p>}

          {(running || loadingRecorded) && !synthesis && !error && (
            <p role="status" className="text-[13px] text-ui-graphite">
              {debateRunning ? "Loading the debate between the specialists." : userId ? "Loading the recorded run." : "Loading the analysis of your past trades."}
            </p>
          )}

          {waking && (
            <Banner kind="info" title="The AI review service is waking up">
              The AI review service was asleep and is waking up. This can take up to a minute the first time.
            </Banner>
          )}

          {error && (
            <Banner
              kind="refused"
              title="The AI review result is not shown"
              action={offerQuick && !running ? (
                <Button
                  variant="secondary"
                  data-testid="run-quick-instead"
                  onClick={() => { setMode("quick"); runAnalysis("quick"); }}
                >
                  Run a quick audit instead
                </Button>
              ) : undefined}
            >
              {error}
            </Banner>
          )}
        </div>
      </div>

      {!userId && !running && !synthesis && !error && (
        <div className="order-2"><EmptyState title="No review on this page yet">Start review writes one about the stored orders. Every number in it is the audit&apos;s.</EmptyState></div>
      )}

      {/* The answer's place while the run is read: the summary card arrives here, so nothing below it jumps. */}
      {loadingRecorded && (
        <div aria-hidden="true" className="order-2 flex flex-col gap-4 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui lg:p-5">
          <Skeleton className="h-6 w-72 max-w-full" />
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-16" />
        </div>
      )}

      {/* The four specialists as printed notes at their natural height, in two balanced columns (design v3 fixes A7).
          A Quick audit has no specialists to show, and neither has a run that failed before any of them started. */}
      <div className={cn("order-3 grid gap-4 sm:grid-cols-2", (!showSpecialists || (error && Object.keys(cards).length === 0) || (!userId && !running && !synthesis && Object.keys(cards).length === 0)) && "hidden")} data-testid="council-notes">
        {AGENT_ORDER.map((agent, idx) => {
          const card = cards[agent];
          const isRunning = card?.status === "running" || activeAgent === agent;
          const benchmarkNote = agent === "alpha_architect" && card?.status === "done" && !card.failed
            ? alphaBenchmarkNote(card.flags)
            : "";
          const status = isRunning ? "Streaming" : card?.status === "done" ? (card.failed ? "Unavailable" : "Done") : "Idle";

          if (loadingRecorded && !card && !isRunning) {
            return (
              <article key={agent} aria-label={`Section ${idx + 1} of 4: ${agentLabel(agent)}`} className="min-w-0" data-testid="council-skeleton" aria-busy="true">
                <div className="flex h-full min-w-0 flex-col gap-3 rounded-xl border border-ui-rule bg-ui-raised p-4 shadow-ui lg:p-5">
                  <h3 className="text-[16px] font-semibold text-ui-ink">{agentLabel(agent)}</h3>
                  <div aria-hidden="true" className="flex flex-col gap-2">
                    <span className="block h-4 w-full rounded-md bg-ui-overlay" />
                    <span className="block h-4 w-11/12 rounded-md bg-ui-overlay" />
                    <span className="block h-4 w-2/3 rounded-md bg-ui-overlay" />
                  </div>
                </div>
              </article>
            );
          }

          return (
            <article key={agent} aria-label={`Section ${idx + 1} of 4: ${agentLabel(agent)}`} className="min-w-0">
            <div className="flex h-full min-w-0 flex-col gap-3 rounded-xl border border-ui-rule bg-ui-raised p-4 text-[14px] shadow-ui lg:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="min-w-0 flex-1 text-[16px] font-semibold text-ui-ink">{agentLabel(agent)}</h3>
                {/* a finished section shows its rating where its state was; the benchmark's model label is never shown as a rating */}
                {status === "Done" && agent !== "alpha_architect" && card?.rating
                  ? <span className="rounded-full bg-ui-overlay px-2.5 py-0.5 text-[13px] font-medium text-ui-ink"><span className="sr-only">Rating: </span>{ratingWords(card.rating)}</span>
                  : status === "Done" ? null : <span className={cn("text-[13px]", isRunning ? "text-ui-ink" : "text-ui-graphite")}>{status}</span>}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {isRunning ? (
                  <motion.p key="streaming" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="text-[13px] leading-5 text-ui-graphite">
                    Working on its part of the audit.
                  </motion.p>
                ) : !card ? (
                  <motion.p key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="text-[13px] leading-5 text-ui-graphite">
                    Waiting for the run.
                  </motion.p>
                ) : card.status === "done" ? (
                  <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="space-y-2 text-[13px] leading-5 text-ui-graphite">
                    {card.failed && <p className="text-ui-danger">Unavailable for this run</p>}
                    {/* a demo account has no benchmark: its stored public trades are the seconds around each order, not the 5 minutes the VWAP needs.
                        Code says so; what the model wrote stays as recorded behind a closed control (orders of 2026-12-03, step 2) */}
                    {!card.failed && agent === "alpha_architect" && userId ? (
                      <RecordedBenchmark label={card.rating ? alphaModelLabelNote(card.rating) : ""} finding={card.finding ?? null} sentences={card.sentences ?? []} />
                    ) : (
                      <>
                        {/* the benchmark verdict is the server's sentence from the packet, never the model's enum */}
                        {!card.failed && agent === "alpha_architect" && benchmarkLine && (
                          <p data-testid="council-benchmark-line" className="text-sm text-ui-ink">{benchmarkLine}</p>
                        )}
                        {benchmarkNote && <p>{benchmarkNote}</p>}
                        {agent === "alpha_architect" && !card.failed && card.rating ? (
                          <p data-testid="council-model-label" className="text-[12px]">{alphaModelLabelNote(card.rating)}</p>
                        ) : null}
                        {/* the recorded finding, verbatim (recorded output is never edited) */}
                        {!card.failed && (card.finding || (card.sentences?.length ?? 0) > 0) ? (
                          <div data-testid="council-finding" className="space-y-1.5 font-ui text-[14px] leading-[1.45] text-ui-ink [overflow-wrap:anywhere]">
                            <p className="text-[13px] font-medium leading-4 text-ui-graphite">Language model: its finding, as recorded</p>
                            {card.finding ? <ModelText text={card.finding} /> : null}
                            {card.sentences?.map((s) => <ModelText key={s} text={s} />)}
                          </div>
                        ) : null}
                      </>
                    )}
                    {!card.failed ? <CitedValues card={card} /> : null}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-ui-rule pt-2.5">
                      <p className="text-[13px]">Severity: {ratingWords(card.severity)}</p>
                      {card.flags.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5" aria-label="Flags">
                          {card.flags.slice(0, 2).map((f) => (
                            <li key={f} className="rounded-md bg-ui-overlay px-2 py-0.5 text-[13px] text-ui-ink">
                              {flagText(f)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
            </article>
          );
        })}
      </div>

      {/* Debate */}
      {(debate || debateRunning) && (
        <Card
          className="order-4"
          title="Debate between the specialists"
          sentence={debateRunning ? "Loading the debate." : debate ? `${debate.round_count} round${debate.round_count !== 1 ? "s" : ""}, ${debate.claim_count} claims` : undefined}
        >
          {debate && (
            <div data-testid="council-debate">
            {/* the language-model heading over the debate's model text, as over each specialist's finding */}
            <p className="mb-2 text-[13px] font-medium leading-4 text-ui-graphite">Language model: the specialists&apos; words, as recorded</p>
            {/* the debate as a transcript: speaker in the printer's type, the recorded words verbatim */}
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
              {([["Prosecution", debate.prosecution_summary], ["Defense", debate.defense_summary], ["Key dispute", debate.key_dispute]] as const).map(([who, said]) => (
                <div key={who} className="border-t border-ui-rule pt-2.5">
                  <dt className="text-[14px] font-semibold text-ui-ink">{who}</dt>
                  <dd className="mt-1 text-[14px] leading-snug text-ui-ink"><ModelText text={said} /></dd>
                </div>
              ))}
            </dl>
            </div>
          )}
        </Card>
      )}

      {/* Assessment */}
      {synthesis && view && (
        <Card className="order-2 gap-4" title={ASSESSMENT_HEADING}>
          {view.kind === "incomplete" ? (
            <Banner kind="info" title={view.title}>
              <p>Part of the AI review could not finish, so this run has no grade.</p>
              {view.reasons.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {view.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </Banner>
          ) : (
            <>
              {/* the page's answer: the overall word large, then the word each section got (as recorded) */}
              <div className="flex flex-wrap items-end gap-x-10 gap-y-4" data-testid="council-ratings">
                <p className="text-[14px] text-ui-graphite">Overall<span className="sr-only">: </span><span className="block text-[32px] leading-10 font-semibold text-ui-ink">{ratingWords(view.rating)}</span></p>
                {showSpecialists ? (
                  <dl className="flex flex-wrap gap-x-8 gap-y-3 pb-1">
                    {AGENT_ORDER.filter((a) => a !== "alpha_architect" && cards[a]?.rating && !cards[a].failed).map((a) => (
                      <div key={a}><dt className="text-[13px] text-ui-graphite">{agentLabel(a)}</dt><dd className="text-[16px] font-medium text-ui-ink">{ratingWords(cards[a].rating)}</dd></div>
                    ))}
                  </dl>
                ) : null}
              </div>
              <ModelText className="max-w-[68ch] text-base text-ui-ink" text={synthesis.headline} />
            </>
          )}

          {!synthesis.degraded && findings.length === 0 && noFindingsLine(synthesis) && (
            <p className="text-[14px] text-ui-graphite" data-testid="council-no-findings"><span className="font-medium text-ui-ink">No verified findings.</span> {noFindingsLine(synthesis)}</p>
          )}
          {!synthesis.degraded && notComputableLine(verification) && (
            <p className="text-sm text-ui-graphite">{notComputableLine(verification)}</p>
          )}

          {!synthesis.degraded && findings.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-ui-ink">Key findings</h3>
              <ol className="space-y-4">
                {findings.map((f, i) => (
                  <li key={i} className="flex gap-3 text-sm text-ui-ink">
                    <span className="shrink-0 font-semibold">{i + 1}.</span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <ModelText text={f.text} />
                      <p className="text-ui-graphite">
                        <span className="font-medium text-ui-ink tabular-nums">{formatUsd(f.effect_usd)}</span>
                        {Number.isFinite(f.effect_bps) && <> ({formatSignedBps(f.effect_bps)})</>}
                        <span className="ml-3 inline-block -rotate-3 rounded-[4px] border-[1.5px] border-ui-ink px-1.5 font-mono text-[12px] text-ui-ink">
                          verified
                        </span>
                      </p>
                      <Disclosure summary="How this was computed">
                        <p>{f.method}, {f.n_trades_affected} trades affected</p>
                      </Disclosure>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {!synthesis.degraded && observations.length > 0 && (
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ui-ink">Observations</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-ui-graphite">
                {observations.map((o, i) => (
                  <li key={i}><ModelText text={o.text} /></li>
                ))}
              </ul>
            </div>
          )}

          {synthesis.estimatedMonthlyCostUSD > 0 && (
            <p className="text-sm text-ui-graphite">
              Fees paid in the audited period ({councilScopeLabel(symbol, tradeCount)}):{" "}
              <ValueState
                state="measured"
                size="inline"
                label="Fees paid in the audited period"
                value={formatUsd(synthesis.estimatedMonthlyCostUSD)}
              />
            </p>
          )}
        </Card>
      )}

      {(verification || totalLatencyMs !== null || grounding) && (
        <div className="order-5 flex flex-col gap-1 px-1 text-[13px] leading-5 text-ui-graphite">
          {/* Verification line */}
          {verification && !synthesis?.degraded && verificationLine(verification) && (
            <p>{verificationLine(verification)}</p>
          )}

          {/* Latency footer */}
          {totalLatencyMs !== null && (
            <p>
              {cached
                ? "Stored analysis of the same trades (no new AI calls)"
                : `Analysis completed in ${(totalLatencyMs / 1000).toFixed(2)}s`}
            </p>
          )}

          {/* Grounding stats */}
          {grounding && !synthesis?.degraded && groundingLine(grounding) && (
            <p>{groundingLine(grounding)}</p>
          )}
        </div>
      )}
    </section>
    </MotionConfig>
  );
}
