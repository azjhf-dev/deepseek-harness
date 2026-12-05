# Ontology skill for dsh

A generic, sourced knowledge-graph skill for investigating anything that spans many unlabeled or disconnected sources. Built from the idea that a model has intelligence but not your context: an ontology gives the agent one shared, checkable model of the topic.

## Version pins

- Upstream: deepseek-ai/deepseek-harness at 841f76d.
- This branch (`build/ontology-skill`) is based on `build/code-mode` at 9396b283, which already carries `sdkInlineBudgetTokens` and `toolbox.searchTools/describeTool` (94ef852, 9396b283).

## What is in it

| Path | What |
|---|---|
| `.agents/skills/ontology/SKILL.md` | The skill. About 1,150 tokens by chars/4 (1,412 real prompt tokens on Groq including a short task), well under the 3000-token inline budget. Loaded on demand like any dsh skill. |
| `.agents/skills/ontology/references/schema.md` | Record shapes, confidence guide, relations. Read only when needed. |
| `.agents/skills/ontology/references/vocab.md` | Mapping to PROV, schema.org, SKOS, FOAF, OWL; guardrail placement. |
| `.agents/skills/ontology/scripts/onto.mjs` | Zero-dependency Node CLI over `.ontology/graph.jsonl`: shape checks, `check`, `infer`, JSON-LD export. |
| `.agents/skills/ontology/examples/` | Worked example (synthetic data) and its real output. |

## Install

Project: the skill is already discoverable here (`.agents/skills`). Everywhere: copy `.agents/skills/ontology` to `~/.agents/skills/ontology` (dsh scans `~/.agents/skills` and `<project>/.dsh/skills` too, per `packages/skill/skill-filesystem`).

## Why it stays under context

The skill body is short and points to a reference file and a script. The model loads the body only when the task matches the description, and reads the schema only when it needs it. The graph lives on disk; the model queries it with `conflicts`, `open`, `show` instead of holding it in the prompt. Combined with the tool-search budget, a large tool set and a large investigation both stay out of the prompt until used.

## Guardrails (added after the Coyle talk)

- Shape checks (SHACL-like): every write is validated before it is appended. Rejected: missing source, relation used on the wrong node types, `same_as` not inferred or over conf 0.6, inferred conf over 0.85. `resolve supported|refuted` needs an observed or reported edge at conf 0.7+. `check` audits the file; shapes can be overridden in `.ontology/shapes.json`.
- Provenance (PROV): `--src` is the primary source, `--by` the extractor; JSON-LD export uses prov:hadPrimarySource and prov:wasAttributedTo.
- OWL-lite: `infer` prints inverse, symmetric and transitive links (never stored, conf capped at 0.6).
- Not a dsh hook: nothing in the harness calls the script automatically. The check sits at the write step, not before and after every tool call.

## Model

Six node types: artifact, actor, place, event, concept, hypothesis. Facts are claims (`node.key = value`) and edges (`from -relation-> to`). Each carries a source, a basis (observed, reported, inferred) and a confidence. See `SKILL.md`.

## Run the example

```
bash .agents/skills/ontology/examples/worked-example.sh
```

The case is invented: locating and dating one unlabeled photo from a plate crop, a catalogue page and a travel log. It shows a conflict being flagged, hypotheses tracked and one refuted.

## Use as the Epstein-files-style method (generic)

The video's method maps onto this: sets are artifacts, flight logs and address books are artifacts whose rows become claims and edges, preview copies become `preview_of` edges, file numbering becomes `file_number` claims, "where was this taken" becomes a hypothesis. The skill's People rule applies: sourced leads on public material, no identifying redacted people from appearance.

## Relation to other dsh schemes

Cairn and rea were not found in this repository or in the project notes, so nothing is wired to them. The skill is self-contained: it is another skill in the catalog and its data is a plain file, so it composes with anything that can read files. If "rea" is the reverse-engineering list, the same graph works for decompiling a system: artifacts are binaries and docs, edges are `calls`, `depends_on`.

## Live test (Groq free tier, openai/gpt-oss-20b, one run)

Given the skill and three short sources (a log, an anonymous forum post, a catalogue), the model wrote 18 commands, all accepted first try, and the graph flagged the forum-vs-catalogue location conflict. Weaknesses seen: it gave the anonymous forum post conf 1.0, and linked evidence to the hypothesis from the photo instead of from the source artifact. The skill does not stop those two; a prompt rule or a stricter shape could.

## Limits

- Not run inside a live dsh session. The script, example and one Groq run were done; dsh skill discovery was not exercised here.
- The script enforces sources and finds conflicts; extraction, identity resolution and image reading stay with the model.
- Plain JSONL, fine to roughly 2,000 records.
