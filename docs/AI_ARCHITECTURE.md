# AI architecture

Where language models are used in FillScore, what they are allowed to do, and what was measured about how well that works. The rule behind all of
it: **an LLM never originates a number.** Every number a user sees comes from deterministic TypeScript or Python; models may label, argue and
explain, and any number a model emits is overwritten or dropped. Numbers on this page name their source; the full tables and every caveat are in
[`EVALUATION.md`](EVALUATION.md).

## 1. What the models do

| Feature | Models | What the model writes | What code does |
|---|---|---|---|
| **Quick audit** (default, 1 budget unit) | one call | a synthesis with `{{placeholders}}` | builds the metric packets, inserts values, checks the claims, verifies counterfactuals |
| **Deep audit / Council** (opt-in, 9 units) | four specialists, a bounded two-round prosecution and defense, a synthesis | placeholder text and structured verdicts over numeric packets | same as above, per stage |
| **Ask your execution** (2 units) | a planner call and an answerer call | which tools to run; then typed claims (below) | runs the tools, validates claims, formats numbers, writes the sentence |

Units, the pipeline order and the budget are in `ARCHITECTURE.md` §3. Models are free tiers (Groq and Gemini) routed by `agents/llm_router.py` from
`ml-service/config/llm_routes.yaml` (ADR-0001, no local models); the LLM budget is $0. A run budget (`config/budget.py`) refuses a run that the
free-tier allowance cannot finish, instead of letting a mid-run 429 turn the result into default verdicts. Demo accounts cannot use Ask.

## 2. Grounding contract (compute, then judge)

ADR-0002. Deterministic code builds the **metric packets** (`agents/metrics`). A model never sees raw trades to quote from; it sees packets of
named values and writes `{{namespace.key}}` where a value belongs. Only `agents/render.format_value` inserts a value, and the unit is read from
the key's name (`_usd`, `_bps`, `_score`, `_count`).

If a model writes a number outside a placeholder, `agents/grounding.py` acts in steps: **regenerate once**, then **redact the sentence**, then use a
**code-built fallback sentence**. Measured on the 36 recorded Council and single-call runs plus 3 demo runs
(`python ml-service/evals/placeholder_compliance.py`, [`EVALUATION.md`](EVALUATION.md)):

- synthesis text reached the user as the model wrote it in **2 of 21** council runs and **3 of 18** single-call runs;
- specialists' text was used as written in **53 of 76** outputs (69.7%) for the main specialist model;
- the debate roles rarely fall back to code text (**1 of 42**) but carry most claim-rule redactions (**158** sentences).

The contract guarantees that numbers are *traceable*, not that they are *right*: an input that is wrong is rendered faithfully
(ADR-0002 "Limit"; the 2026-11 audit in `docs/research/AUDIT_2026-11.md` found heuristic inputs in scoring v1, which is why scoring v2 measures from public prints).

## 3. Claim rules

A claim check (`agents/claims.py`) flags language that is advice, prediction, a cause, a mechanism, or an evaluative word with no number in its
sentence. The rules are **versioned** (`config/versions.py`, `CLAIM_RULES_VERSION` 1.4.0 on 2026-11-22; 1.0.0 was the list up to M3 and 1.1.0 to 1.4.0 each added phrasings, 1.2.0 decided from the recorded runs) and every stored result carries the version it was made under, so an offline eval judges each recording by its own rules. Copy
across the product is past-tense findings and "coincided with", never "caused" or "due to" (`CLAUDE.md` rules 1 and 7).

Counterfactual claims ("a different order type would have cost less") must pass a **deterministic verifier** that replays the user's trades
(`agents/verification.py`, `agents/counterfactual.py`, ADR-0005): one forced re-reason, then the claim is dropped.

## 4. Typed claims for Ask (ADR-0018)

For the Ask answer the model no longer writes sentences. It returns:

```json
{ "claims": [ { "claim_type": "COST_TOTAL", "value_ids": ["costs.total_cost_usd"] } ] }
```

`claim_type` is one of **9** code-owned types (`SCORE_GRADE`, `SCORE_RANGE`, `COST_TOTAL`, `COST_MEDIAN`, `COST_EXECUTION_MEDIAN`, `FEES_TOTAL`,
`COSTLIEST_ORDER`, `EXPECTED_COMPARE`, `EXPECTED_INTERVAL`); `value_ids` name measured values and never contain a digit; 1 to 3 claims. Code
validates the shape, that every id exists in the tool results and has the unit of its slot (from the Ask claim rules 1.1.0, which are versioned apart from the Council's, each slot names one exact id,
so total fees cannot fill the total-cost slot), formats each number, and writes the sentence from a fixed past-tense template. Any invalid claim
sends the whole answer to the code-built fallback (`degraded: true`). Groq's strict `json_schema` mode is used where the model supports it
(checked 2026-11-23, ADR-0018), but safety does not rest on it: every reply is validated in code whatever the provider did.

**Measured** (2026-11-23; source `ml-service/evals/ask_claims_runs/summary.json`, made by `python ml-service/scripts/compare_ask_paths.py`, which makes live
free-tier calls and overwrites those files): 12 fixed questions over `demo-moderate`, the same model (qwen3.8-27b), one run per question, 48 of 60
live calls allowed. The runs were recorded under Ask claim rules 1.0.0; the rules were then tightened to 1.1.0 and all twelve claim sets pass them
offline; four answers were re-recorded (56 of 60 calls in all, not in that directory; `EVALUATION.md`). The two columns count different things:
for the typed path, claims that passed every code check (the words are code's); for the old path, sentences the code left unchanged.

| Ask path | Questions | Answers used as the model wrote them | Degraded | Schema-invalid |
|---|---|---|---|---|
| model writes placeholder sentences | 12 | 5 | 7 | 0 |
| model returns typed claims | 12 | **12** | 0 | 0 |

What this does not show: it is one account, one model and one run per question, so it shows the mechanism works, not how often. The typed path
can be partial (no claim for an order count; a set is capped at three claims).

## 5. Evaluation

| Check | Command | Result (date) |
|---|---|---|
| Six invariants over every recording | `python ml-service/evals/run_offline.py` | 0 violations over 36 runs, measured, not gated; `evidence_cited` is reported separately and missed in all 36 (2026-11-22) |
| The committed ablation tables equal what the recordings give | `python ml-service/evals/ablation.py --check` | exit 0, no output (2026-11-22) |
| Placeholder compliance | `python ml-service/evals/placeholder_compliance.py` | table in `EVALUATION.md` |
| Ask paths side by side | `python ml-service/scripts/compare_ask_paths.py` (live calls; overwrites the raw runs) | 12 of 12 against 5 of 12 (2026-11-23; read `summary.json`) |
| Output guards of Ask, red-teamed offline | `cd ml-service && .venv/bin/python -m pytest tests/test_ask_redteam.py -q` | 178 passed (2026-12-04; `docs/milestones/M5.md` describes how the cases were found) |

The Council ablation (nine calls against one) is **small and descriptive**: three synthetic demo traders, six runs each, two prompt versions. It
is not evidence that one arm is better. `evidence_cited` fails on every run of both arms (18 of 18) because the recordings were made before a
renderer fix; it is reported, not gated. No recording was made under the current claim rules (1.4.0). A re-recording is parked.

## 6. Prompt injection and data exposure

The Council receives numeric packets only, so there is no user-supplied free text to inject into. Ask takes the user's question, and its answer
comes from deterministic tools with output guards red-teamed offline (178 test items in `tests/test_ask_redteam.py` on 2026-12-04). Errors reach the browser only as typed
codes with fixed messages. Council traces go to Langfuse and errors to Sentry; both are off in tests (`FILLSCORE_TRACING=0`). Not built: an
`ENCRYPTION_KEY` rotation tool (ROADMAP G4).

What leaves the system: the metric packets (aggregates of measured values) and, for Ask, the user's question text go to the routed free-tier
providers. `ml-service/config/llm_routes.yaml` notes that free-tier Gemini content is used to improve Google's products, which is why only
aggregate packets are sent to it. Whether any account identifier is in a packet was not checked for this page.

## 7. Limits stated plainly

- The measured score never depends on a model: scoring v2 is deterministic (`scoring_v2/`, version files with a hash).
- The cost-versus-expected model is fitted on January 2024 only.
- The Council's resumable stream lives in one process: a restart loses unfinished runs (`ARCHITECTURE.md` §7).
- Demo data is partly real: trader behaviour is synthetic and fill prices come from real prints (`ARCHITECTURE.md` §5).
