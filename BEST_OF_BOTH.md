# best-of-both: dsh ontology skill + rules-as-tests

Branch `build/best-of-both` of azjhf-dev/deepseek-harness. It keeps everything from `build/ontology-skill` (which sits on `build/code-mode`, on upstream `841f76d`) and adds the practices from one public AI-assisted monorepo write-up that this fork did not have.

## Pins

| What | Pin |
| --- | --- |
| Upstream deepseek-ai/deepseek-harness (MIT, ~291k stars on 2026-12-06) | `841f76d` |
| This fork's base branch `build/ontology-skill` | `b5860d2a` |
| Reference repo yesid-dev/transit (MIT, 13 stars on 2026-12-06) | `f64855587cd88ae589e307fbb17d8d1a38073315` |
| Reference post | https://www.reddit.com/r/ChatGPTCoding/s/BcxiY6GnoL (self-reported, one author, unverified) |

## Why this base

Reuse-first rule: 1k+ stars is a base, 100 to 1k is incorporated, under 100 is built fresh. deepseek-harness is the base. transit has 13 stars and is an app (transit map), not a harness, so no transit code is copied here. Only its practices are re-implemented from scratch, with MIT attribution to the idea source.

## What came from where

| Practice | From | Here |
| --- | --- | --- |
| Token-budgeted tool types, docs on demand | this fork (code-mode) | unchanged |
| Typed graph with provenance, trust tiers, contradictions | this fork (ontology skill) | unchanged, now audited by a rule |
| Locked terms with `Avoid` lines | transit GLOSSARY.md pattern | `GLOSSARY.md` + `glossary-avoid` check |
| Invariant slips twice, replace reminder with a test | transit post | `.agents/rules/rules.mjs`, `slip`, `promote-due` |
| Unknown is not zero | transit post | `unknown-is-not-zero` rule |
| Small root agent file | transit AGENTS.md (5.7 KB) | `agents-md-small` warning (upstream AGENTS.md is 19.7 KB, it warns) |
| Bounded packets, different-model reviewer | transit post | `docs/agent-packets.md` |

## Verified and not verified

- Verified: `node --test .agents/rules/tests/rules.test.mjs` passes (4 tests, incl. a planted COALESCE caught, hook exit 2). `rules.mjs check` runs clean on this tree with one warning.
- Not verified: the hook file `.agents/rules/hooks.example.json` is not run live (needs a DeepSeek API key). The lefthook job was added but lefthook was not installed here.
- Not adopted: Append-only Parquet and the per-model role split as a measured result. They are app architecture or unmeasured.
- The AGENTS.md size warning is not fixed. Shrinking upstream's file would diverge from upstream; decide separately.
