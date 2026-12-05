# Evaluation

Moved from the README on 2026-12-04 (order 2026-12-03, D1) without changes to its figures. The README's "Engineering highlights" quote the
numbers in it with their sources; this page is the full record, with its caveats.

**Public page (2026-12-05, order D1/D2).** The tables below are also published at `/evals`, rendered from `ml-service/evals/results/*.json`, which
`python -m evals.export_results` computes from the stored recordings with the same code as the commands named here (CI runs it with `--check`).
The page types no number: a test scans its text against those files. `python -m evals.check_versions` (CI) fails when a prompt or claim-rules
version in `ml-service/config/versions.py` changes without a committed result made under it (`ml-service/evals/results/VERSIONS.json`). The
versions in force on 2026-12-05 that no recording was made under (prompt 1.8.0, claim rules 1.4.0, ask claim rules 1.1.0) are excused as they
stand, never for a bump.

What the offline evaluation of the Agent Council found, and what it did not. `python ml-service/evals/run_offline.py` judges every stored recording against six invariants; `python ml-service/evals/ablation.py --check` confirms that the committed tables (`ml-service/evals/ablation_results_v3.md`) equal what the recordings produce (exit 0, no output). Both were run on 2026-11-22.

| Arm | Runs | Invariants per run | Gated violations | `evidence_cited` misses (measured) | Flagged by claim rules 1.2.0 | Flagged by claim rules 1.3.0 |
|---|---|---|---|---|---|---|
| Nine-call Council | 18 | 6 | 0 | 18 of 18 | 14 of 18 | 14 of 18 |
| Single call | 18 | 6 | 0 | 18 of 18 | 4 of 18 | 4 of 18 |

How to read it, plainly:
- The 36 recordings are three synthetic demo traders, six runs each, on two prompt versions. This is a small, descriptive check, **not** evidence that one arm is better. A claim rule judges the words of a run; a run can be flagged for one sentence.
- `evidence_cited` fails on every run of both arms: the recordings were made before the renderer fix that lets a run state the required value (`docs/research/LOG.md` §Z, §AB). It is reported, not gated.
- Claim rules 1.2.0 and 1.3.0 are measured on every recording, whatever rules it was made under. The current rules are 1.4.0 (2026-11-22); no recording was made under them.
- The offline runner exits 0 (0 violations) since golden set `v4` (packets only) owns the three re-recorded demo runs.
- **Placeholder compliance** (the model writes `{{placeholders}}`, code inserts the numbers). Command: `python ml-service/evals/placeholder_compliance.py` (offline; the 36 recordings and the 3 demo runs). Unit: one agent output. "Written" = the model's text was used as written; "regenerated" = a number outside a placeholder made the system ask again once; "code fallback" = the text was removed and code built a sentence. Numeral redactions and claim-rule redactions count sentences removed. Models are the router's record for that role; recordings span prompt versions 1.2.0 to 1.8.0 and are descriptive, not a model ranking.

| Arm | Role | Model (as recorded) | Runs | Agent outputs | Written by the model | Regenerated | Code fallback | Numeral redactions | Claim-rule redactions |
|---|---|---|---|---|---|---|---|---|---|
| council | specialist | groq/qwen/qwen3.8-27b | 19 | 76 | 53 (69.7%) | 8 (10.5%) | 15 (19.7%) | 7 | 14 |
| council | specialist | groq/qwen/qwen3.8-27b, groq/openai/gpt-oss-20b | 2 | 8 | 3 (37.5%) | 3 (37.5%) | 2 (25.0%) | 1 | 2 |
| council | debate | groq/openai/gpt-oss-20b | 21 | 42 | 26 (61.9%) | 15 (35.7%) | 1 (2.4%) | 8 | 158 |
| council | synthesis | groq/qwen/qwen3.8-27b | 20 | 20 | 2 (10.0%) | 15 (75.0%) | 3 (15.0%) | 18 | 7 |
| council | synthesis | groq/qwen/qwen3.8-27b, groq/openai/gpt-oss-120b | 1 | 1 | 0 (0.0%) | 1 (100.0%) | 0 (0.0%) | 0 | 0 |
| single | synthesis | groq/qwen/qwen3.8-27b | 18 | 18 | 3 (16.7%) | 15 (83.3%) | 0 (0.0%) | 8 | 0 |

  Read: synthesis text reached the user as the model wrote it in 2 of 21 council runs and 3 of 18 single-call runs; specialists did so in about 70% of outputs. The debate roles rarely fall back to code text (1 of 42) but carry most claim-rule redactions (158 sentences).
- **Ask: typed claims instead of sentences** (ADR-0018, accepted for the Ask answer only; the Council is unchanged). In the new path the model returns claims (a claim type and the ids of measured values, never a digit); code validates them, formats the numbers and writes the sentence from a fixed template; any invalid claim gives the same code-built answer as before. Measured on 2026-11-23 on 12 fixed questions over `demo-moderate` (`ml-service/evals/ask_questions.py`, committed before any live call), the same model (groq/qwen/qwen3.8-27b), one run per question, 48 of the 60 live calls allowed, command `python ml-service/scripts/compare_ask_paths.py`; raw runs in `ml-service/evals/ask_claims_runs/`:

| Ask path | Questions | Answers used as the model wrote them | Degraded | Schema-invalid | Mean live calls per question |
|---|---|---|---|---|---|
| Old: the model writes placeholder sentences | 12 | 5 | 7 | 0 | 2.00 |
| New: the model returns typed claims | 12 | 12 | 0 | 0 | 2.00 |

  Read: this is one account, one model and one run per question, so it shows the mechanism works, not how often. "As the model wrote them" means the code changed nothing in the old path, and for the new path that the claims passed every check (the words are code's). The new path can be partial: it has no claim for an order count (the answer to "how many orders were measured and what did they cost" gave the cost only) and caps a set at three claims. The runs were made under claim rules 1.0.0; a review then tightened the rules (1.1.0: each slot names its exact value, and one interval sentence was corrected) and all twelve claim sets pass the stricter rules offline, so the counts stand; the four Home answers were recorded again under 1.1.0 (56 of the 60 live calls in all). Details: `docs/research/LOG.md` §AM.
- Source files: `ml-service/evals/ablation_results_v3.md`, `ml-service/evals/ablation_notes_v3.md`.

## Tests, as last recorded in the README before this move

Run on 2026-11-25 (after the design v5 orders): ml-service pytest 1909 passed (9 deselected); backend vitest 1145 passed (135 files), tsc clean; frontend vitest 902 passed (93 files), tsc clean, lint 0 errors, build ok; end-to-end 83 passed, 0 skipped; MCP server 26 passed; guard table 214 passed. The route table in `ARCHITECTURE.md` is checked against the code by a test. The counts of the final checks of the order of 2026-12-03 are in the README's "Engineering highlights".
