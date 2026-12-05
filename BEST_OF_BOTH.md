# best-of-both: dsh ontology skill + rules-as-tests

Branch `build/best-of-both` of azjhf-dev/deepseek-harness. It keeps everything from `build/ontology-skill` (which sits on `build/code-mode`, on upstream `841f76d`) and adds the practices from one public AI-assisted monorepo write-up that this fork did not have.

## Pins

| What | Pin |
| --- | --- |
| Upstream deepseek-ai/deepseek-harness (MIT, ~291k stars on 2026-12-06) | `841f76d` |
| This fork's base branch `build/ontology-skill` | `b5860d2a` |
| Idea source repo https://github.com/yesid-dev/transit (MIT, 13 stars on 2026-12-06, not forked or copied) | `f64855587cd88ae589e307fbb17d8d1a38073315` |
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
| Small root agent file | transit AGENTS.md (5.7 KB) | `agents-md-small` rule; root AGENTS.md trimmed to 4.7 KB (see below) |
| Bounded packets, different-model reviewer | transit post | `docs/agent-packets.md` |

## Verified and not verified

- Verified: `node --test .agents/rules/tests/rules.test.mjs` passes (4 tests, incl. a planted COALESCE caught, hook exit 2). `rules.mjs check` runs clean on this tree with one warning.
- Not verified: the hook file `.agents/rules/hooks.example.json` is not run live (needs a DeepSeek API key). The lefthook job was added but lefthook was not installed here.
- Not adopted: Append-only Parquet and the per-model role split as a measured result. They are app architecture or unmeasured.

## AGENTS.md trim

Root `AGENTS.md` went from 19,701 bytes (upstream 841f76d) to 4,694 bytes, under the 6,144 byte budget. `CLAUDE.md` still symlinks it.

- Kept in root: hard boundaries (Session data, app launch, credentials, sandbox, banned wording), a short command list, one-line conventions with their links, review pointers.
- Moved unchanged to `.agents/reference/agents-full.md`: the complete original text, including the package map, full command list and every long convention. Agents fetch it by keyword when a root rule is not enough.
- Dropped from root only as duplicates of linked docs: the package layout tree and the long explanations of some conventions. No rule was deleted; each is still in the full file.
- This diverges from upstream's root file. To take upstream changes, merge them into `agents-full.md` and re-trim.
- Checks: `rules.mjs check` 0 errors 0 warnings; rules tests 4 of 4 pass; `git diff --check` clean. The upstream gates (`doc-sync`, `verify-doc-budgets`) were not run because dependencies are not installed here.

## Using this branch

A ready prompt for dsh Creator mode is in [docs/creator-mode-prompt.md](docs/creator-mode-prompt.md).
