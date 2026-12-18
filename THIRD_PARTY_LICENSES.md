# Third-party licences added for the design work (M8)

This file lists dependencies added since M8 phase 2a began (2026-11-19), with the licence terms as far as they could be read. It is not a full inventory of every transitive package; `npm ls` and the lock files are the inventory.

## GSAP (animation library)

| Package | Pinned version | Licence field of the package | Where it is used |
|---|---|---|---|
| `gsap` | 3.15.1 | `Standard 'no charge' license: https://gsap.com/standard-license` | `frontend/app/lib/motion.ts` and client components of the design lab (`useGSAP`, `Flip`, core tweens). No other plugin is imported. |
| `@gsap/react` | 2.1.2 | `SEE LICENSE AT https://gsap.com/standard-license` | `useGSAP` in client components only |

**What was read on 2026-11-19, and what could not be.**

- The package files carry no licence text, only the URL above.
- The GSAP repository README (`github.com/greensock/GSAP`) states that the standard "no charge" licence is at `https://gsap.com/standard-license`, that the copyright is "Copyright (c) 2008-2026, GreenSock", and that GSAP is "100% FREE ... even for commercial use" with its plugins (SplitText, MorphSVG and the others) free as well.
- `gsap.com` shows the banner "GSAP is now free for everyone, thanks to Webflow's support!" and the footer "GSAP - A Webflow Product".
- On 2026-11-19 the licence page was down (a forum notice). **It was read on 2026-11-20 from https://gsap.com/community/standard-license/ (HTTP 200).** Title "Standard "No Charge" GSAP License"; "Effective date: April 30, 2025"; "Last modified date: May 30, 2025"; "Copyright (c) 2025, Webflow". The page also incorporates Webflow's Terms of Service (https://webflow.com/legal/terms); that page was not read.

**Terms (short quotes):**

- Commercial use: FAQ "Can I really use GSAP in commercial projects without paying anything?" Answer: "Yes, really! Commercial usage is covered under the standard license."
- Plugins: "All of GSAP including the plugins that were formerly "members-only"" can be used in commercial projects at no charge.
- Grant: "a non-exclusive, worldwide license to use, reproduce, display, and implement GSAP Products" "solely for Permitted Uses". Webflow keeps all intellectual property. No attribution is required; removing or altering "proprietary notices or branding" is forbidden. There is no redistribution or sublicensing clause.
- Restriction (III.1): no use for "Prohibited Uses" without prior written consent. A Prohibited Use is use of GSAP "in tools that allow users to build visual animations without code" that "encourages, induces, or materially assists in creating a solution that competes with Webflow's visual animation building capabilities". FillScore is an audit product and builds no animation tool. The FAQ says AI-generated code is not a Prohibited Use.
- Change: Webflow may modify the licence by posting revised terms, provided the change does not "result in any material degradation to the security, integrity, or functionality" of GSAP.
- Termination: Webflow "may terminate this GSAP License and revoke your access in its discretion" "if you fail to comply"; on termination use must stop and copies be destroyed.
- Not open source: the page says neither "open source" nor "proprietary". Webflow keeps ownership, the grant is limited to Permitted Uses and there is a field-of-use restriction; by the OSI definition this is not an open-source licence (our reading, not the page's words).

**Result:** nothing on the page contradicts the points in the orders of 2026-11-20 (commercial use at no charge including all plugins; a restriction for no-code visual animation tools that compete with Webflow; Webflow may modify or terminate; proprietary-free, not OSI open source). Two nuances: the competition test is "encourages, induces or materially assists" a competing tool (narrower than "could compete"), and termination is tied to non-compliance. The text is dated 2025; the live copy was not checked beyond the page's own "Last modified" line. Versions stay pinned.

## meteorjson (Python, transitive): kept, review by 2027-05-01

Read on 2026-12-16 from `https://pypi.org/pypi/meteorjson/json`, the wheel's PyPI attestation, and the LangChain repositories.

| Fact | Value | Source |
|---|---|---|
| Version | 3.13.0 (the only release; uploaded 2026-12-09) | PyPI JSON API, `releases` |
| Publisher | the PyPI organisation `trailofbits` (Trail of Bits; owner account `DarkaMaul`). **Not the LangChain organisation** | PyPI JSON API, `ownership` |
| Built from | GitHub `trailofbits/meteorjson`, workflow `artifact.yaml`, environment `pypi` (trusted publishing) | `https://pypi.org/integrity/meteorjson/3.13.0/<wheel>/provenance`, read for the cp311 manylinux x86_64 wheel |
| Source repo | `https://github.com/trailofbits/meteorjson` | PyPI JSON API, `project_urls.source` |
| Licence | `MPL-2.0 AND (Apache-2.0 OR MIT)`, the same expression as orjson | PyPI JSON API, `license_expression` |
| Who declares it | `langsmith` 0.16.12: `meteorjson>=3.13.0; platform_python_implementation != "PyPy"`; `langgraph-sdk` 0.4.17: `meteorjson>=3.13.0` | `requires_dist` of both releases on PyPI; the same line in `langchain-ai/langsmith-python` `pyproject.toml` |
| How LangChain links to the publisher | the merged pull request that made the switch, `https://github.com/langchain-ai/langgraph/pull/10101` (merged 2026-12-10), calls meteorjson "Trail of Bits' recently published fork" and links to Trail of Bits' announcement, `https://blog.trailofbits.com/2026/12/10/unpatched-critical-vulnerabilities-in-orjson/`. The link is in that description; no LangChain file with a link to the GitHub account was found | the pull request, read with `gh api` |

**Reason it is kept:** the newest orjson (3.13.0) has four advisories with no fixed release, and LangChain moved `langsmith` and `langgraph-sdk` to this fork for them, so keeping `langgraph` 1.3.3 removes orjson without an allowlist entry. FillScore code does not import it.

**Review by 2027-05-01:** Trail of Bits states that it maintains the fork through 2027-05-31 (the fork's README). Before that date, check what `langsmith` and `langgraph-sdk` depend on and move off the fork if a maintained package exists.

## Other additions

| Package | Pinned version | Licence | Use |
|---|---|---|---|
| `meteorjson` (Python, transitive) | 3.13.0 | MPL-2.0 AND (Apache-2.0 OR MIT) (wheel METADATA, read 2026-12-15) | Trail of Bits' fork of orjson, pulled in by `langgraph-sdk` 0.4.17 and `langsmith` 0.16.12 under `langgraph` 1.3.3; replaces `orjson`, which has four unfixed advisories (`SECURITY.md`). FillScore code does not import it |
| `langgraph` (Python) | 1.3.3 (was 1.2.24) | MIT (not re-read; unchanged licence of the earlier pin) | `ml-service/agents/council.py` `StateGraph` |
| `@axe-core/playwright` | 4.14.0 | MPL-2.0 (package field) | dev only: accessibility scan of the design lab in Playwright |
| `@scalar/api-reference-react` | 0.9.101 | MIT (package field, `npm view`, 2026-12-04) | the interactive API reference on `/docs/api` only: loaded through `next/dynamic` with SSR off, so no other route ships it |
| `matplotlib` (Python, **design v7 Gate 0 only**) | 3.11.2 | Matplotlib licence (PSF-based, BSD-compatible; read from the package METADATA 2026-12-18; docs read through Context7, `/websites/matplotlib_stable`, the same day) | draws the static Gate 0 frames: `ml-service/design_v7/gate0.py`, run in its own venv `.work/design-v7/venv` (gitignored), **not in `requirements.txt`, not in the service, not shipped** |
| `pillow` (Python, matplotlib's PNG writer) | 13.0.0 | MIT-CMU (package METADATA, 2026-12-18) | same venv only |
| `fonttools` + `brotli` (Python) | 4.69.1 + 1.2.1 | MIT and MIT (package METADATA, 2026-12-18) | same venv only: converts the repo's own `geist-sans-latin.woff2` and `departure-mono.woff2` (both OFL, already in production) to ttf for the frames. No new font |
| `lenis` | 1.3.29 | MIT (package field, read 2026-12-17; docs read through Context7, `/darkroomengineering/lenis`, the same day) | landing page smooth scroll (`app/components/marketing/LandingMotion.tsx`), dynamic import, marketing only. It was in use before this row was written; the row was missing |
| `motion` | 14.14.0 | MIT (package field, read 2026-12-17) | `app/components/AgentCouncil.tsx` only (status text fade). In use before this row was written; the row was missing |
| `@number-flow/react` | 0.6.2, **removed 2026-12-18** | MIT | was imported only by `app/ui/Figure.tsx` and the v3 design lab; no production page used it. Removed in the v7 clean-up (step 1) together with `Figure.tsx` and the v3 `Counter.tsx` |
| Instrument Serif (font) | **removed 2026-12-18** | SIL Open Font License 1.1 | was in the v6 design lab only; deleted with `design-lab/v6` (v7 step 1). Never in a production page |
| Cal Sans (font, **design v8**) | 2.1.1 (npm `cal-sans`, repository github.com/calcom/sans; GitHub licence API `ofl-1.1`, read 2026-12-18) | SIL Open Font License 1.1 (`OFL.txt` of the package, kept as `frontend/app/fonts/CALSANS-OFL.txt`; the README says "Free for commercial and personal use"; the OFL header names no Reserved Font Name, so a subset may keep the name) | display headings and big buttons of the v8 design lab. Subset `app/fonts/calsans-display-latin.woff2` (31.5 kB from 290 kB): fonttools 4.x instancer pins opsz 45, GEOM 50, YTAS and SHRP at default, ital 0, keeps wght 500 to 700; Latin only. Cut in a scratch venv outside the repo. **Not in any production page yet**; production use waits for Deepanshu's review of v8 |
| Geist Mono (font, **design v8**) | from the `geist` 1.9.2 release (`dist/fonts/geist-mono/GeistMono-Variable.woff2`) | SIL Open Font License 1.1 (same licence text as Geist Sans, `app/fonts/GEIST-OFL.txt`) | figures in the v8 lab, tabular. Subset `app/fonts/geist-mono-latin.woff2` (22.5 kB from 71 kB), same Latin range, kern, calt, tnum and zero kept |
| `@seriousme/openapi-schema-validator` | 2.12.0 | MIT (package field, `npm view`, 2026-12-04) | backend dev only: the test that the OpenAPI description is valid 3.1 |
| `model2vec` (Python) | 0.13.0 | MIT (package METADATA, read 2026-12-17; docs read through Context7, `/minishlab/model2vec`, the same day) | **evaluated, not shipped, not in `requirements.txt` or the lock:** `ml-service/scripts/experiment_rag_hybrid.py` and `scripts/measure_rag_rss.py` use it to measure vectors for "Ask the method". Its install pulled `model2vec-rs` 0.6.1 (MIT), `huggingface-hub` 2.8.0 (Apache-2.0), `safetensors` 0.8.0 and `tokenizers` 0.23.3 (Apache-2.0 classifiers). Decision and numbers: `ml-service/evals/results/rag_memory.json`, `docs/research/LOG.md` |
| `minishlab/potion-base-8M` (model weights) | revision `bf8b056651a2c21b8d2565580b8569da283cab23` | MIT (Hugging Face model card tag `license:mit`, API read 2026-12-17) | same experiment only; about 30 MB, downloaded to the Hugging Face cache, never committed |
| IBM Plex Sans, IBM Plex Mono, Hanken Grotesk, Schibsted Grotesk | via `next/font/google` (self-hosted at build) | SIL Open Font License 1.1, read 2026-11-19 in `github.com/google/fonts` (`ofl/ibmplexsans`, `ofl/ibmplexmono`, `ofl/hankengrotesk`, `ofl/schibstedgrotesk`, each `OFL.txt`; copyright lines: IBM Corp. 2017 for both Plex families, "The Hanken Grotesk Project Authors" 2021, "The Schibsted-Grotesk Project Authors" 2023) | **2026-11-20, the choice is made:** IBM Plex Sans (400, 500, 600) and IBM Plex Mono (400, 500) ship in production through `next/font` in `app/layout.tsx`; Hanken Grotesk and Schibsted Grotesk are loaded by the design lab layout only (a route that answers 404 in production) |
