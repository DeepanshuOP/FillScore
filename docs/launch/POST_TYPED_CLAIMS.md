# Typed claims: stopping an LLM from writing numbers

*Draft for Deepanshu to post. Written 2026-12-15. Every number below was measured in this repository; its source is named beside it.*

FillScore is an open-source auditor for crypto trades. It looks at orders that already happened and measures what they cost: the spread
paid, how far the price moved during the order, the fees, and what unfilled orders cost. All of that is deterministic code. A language model
only explains the results in plain words.

That split has one hard rule: **a language model never writes a number that a user sees.** If an explanation says "your median execution
cost was 3.1 basis points", the 3.1 must come from tested code, not from the model's guess at what the code said. This post is about how I
enforced that rule in the "Ask" feature, what failed first, and what the measurement does and does not show.

## The first design: placeholders

The first version gave the model the measured values under names, and asked it to write sentences with placeholders instead of digits:

> "The median execution cost was {{median_cost_bps}}."

Code then replaced each placeholder with the stored value, formatted by code. Around that sat three checks:

1. **A numeral check.** Any digit outside a placeholder was removed. If too much was removed, the system asked the model once more, and if
   that also failed, code wrote a plain sentence itself.
2. **A claim check.** Versioned rules removed sentences that gave advice ("you should"), predicted ("will"), or stated a cause ("because of",
   "due to"). The product audits the past; it does not advise, and it reports correlation, never causation.
3. **A verifier** that recomputed proposed findings from the stored data.

This worked, in the sense that no model-written number reached a user. The offline judge in the repository found 0 gated violations across
36 recorded audit runs of six invariants each (`python ml-service/evals/run_offline.py`, judge run on 2026-11-22; table in
`docs/EVALUATION.md`).

But it worked by throwing text away. Over the 36 recordings plus the 3 demo runs, the final summary of the nine-call audit reached the user
as the model wrote it in only 2 of 21 Council runs; the rest were regenerated or replaced by code
(`python ml-service/evals/placeholder_compliance.py`, table in `docs/EVALUATION.md`). The model kept writing things the checks had to
remove: an order id with digits in it, a "because". The
guardrail held, but the model was doing a job it was bad at, and code was cleaning up after it.

## The second design: typed claims

For Ask, the feature where a user asks a question about their own past orders, I changed what the model is asked to produce. It no longer
writes sentences. It returns a list of **claims**, each one a type from a closed list plus the ids of measured values:

```json
{"claims": [{"type": "median_cost", "value_ids": ["orders.median_cost_bps"]}]}
```

There is no field where a digit could go. The schema is sent with Groq's strict structured outputs (`strict: true`, every field required,
no extra properties), which Groq documents for the model used here (`https://console.groq.com/docs/structured-outputs`, read 2026-11-23;
recorded in `docs/research/LOG.md` §AM).

Code then does everything that involves a number or a word:

1. It checks each claim: the type exists, every id names a value that was actually measured for this account, and the value fits the type.
2. It formats each value with the same formatter the rest of the product uses.
3. It writes the sentence from a fixed template for that claim type.

If any claim is invalid, the answer is the same code-built answer the old path fell back to. The design is recorded in
`docs/research/decisions/ADR-0018-structured-claims.md`.

The model still does the part it is good at: reading a question and deciding which measured facts answer it. It no longer does the parts it
was bad at: copying numbers, and choosing words that stay inside the rules.

## What I measured

I wrote 12 questions about one demo account (`demo-moderate`) and committed them before any live call (`ml-service/evals/ask_questions.py`).
Then `ml-service/scripts/compare_ask_paths.py` ran each question once through the old path and once through the new path, with the same
model (`qwen/qwen3.8-27b` on Groq's free tier) on 2026-11-23. Raw runs are in `ml-service/evals/ask_claims_runs/`.

| Path | Questions | Answers used as the model wrote them | Degraded | Live calls per question |
|---|---|---|---|---|
| Old: placeholder sentences | 12 | 5 | 7 | 2.00 |
| New: typed claims | 12 | 12 | 0 | 2.00 |

Source: `ml-service/evals/ask_claims_runs/summary.json`, also published on the `/evals` page of the site.

The 7 degraded old-path answers broke down like this (from the same runs): 3 were empty after the checks (each named an order and lost the
order id to the numeral check), 3 were removed for advice, prediction or a cause, and 1 held a number that was not a measured value. The
comparison used 48 live calls; four answers were then recorded again under the tightened rules, 56 of the 60 live calls I allowed in all
(`docs/EVALUATION.md`).

## What this does not show

These caveats are as important as the table, and they are on the `/evals` page next to it.

- **It is small.** One account, one model, one run per question. It shows the mechanism works. It does not show how often it works, and it
  is not a comparison of models.
- **"As the model wrote them" means different things in the two rows.** In the old path it means code changed nothing in the model's text.
  In the new path the words are always code's, so it means the claims passed every check. The new path wins partly because it asks the model
  for less.
- **The new path can be partial, silently.** "How many orders were measured and what did they cost?" got the cost only, because the closed
  list has no claim type for a count, and the answer did not say something was left out. A request for the five costliest orders listed
  three, because a claim set is capped at three. On the count question the old path's answer was more complete.
- **The rules changed after the runs.** They were recorded under Ask claim rules 1.0.0; a review then tightened them to 1.1.0. All twelve
  claim sets pass the stricter rules offline, so the counts stand, but the live runs were not repeated in full.
- **Template wording can read oddly.** A tiny value printed as "> -0.01 bps" inside a sentence. The number is right; the sentence is stiff.

## What I took from it

Checking a model's text after the fact is a filter. It catches violations, but you pay for each catch with a regenerated call or a
fallback sentence, and the user gets a worse answer. Narrowing what the model is allowed to produce moves the rule from a filter into the
interface: there is nowhere for a digit to go, so there is nothing to catch.

It is not free. A closed list of claim types decides what the product can say, and anything outside the list is dropped. For an audit
product that is the right trade: an answer that is true and partial is acceptable, and an answer with one invented number is not. The next
step is to make the partial case visible ("the count was not included") instead of silent.

The code, the recordings and the evaluation page are public: the judge and exporter commands above rebuild every number in this post from
committed files, and CI checks that the published results match them (`python -m evals.export_results --check`).

*FillScore audits past execution. It does not predict prices or give trading advice.*
