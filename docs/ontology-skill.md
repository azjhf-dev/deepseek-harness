# Ontology skill for dsh

A generic, sourced knowledge-graph skill for investigating anything that spans many unlabeled or disconnected sources. Built from the idea that a model has intelligence but not your context: an ontology gives the agent one shared, checkable model of the topic.

## Version pins

- Upstream: deepseek-ai/deepseek-harness at 841f76d.
- This branch (`build/ontology-skill`) is based on `build/code-mode` at 9396b283, which already carries `sdkInlineBudgetTokens` and `toolbox.searchTools/describeTool` (94ef852, 9396b283).

## What is in it

| Path | What |
|---|---|
| `.agents/skills/ontology/SKILL.md` | The skill. About 1,250 tokens by chars/4, well under the 3000-token inline budget. Loaded on demand like any dsh skill. |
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

## Source trust and evidence linking (added after the Chalef and Coyle talks)

Research done through YouTube in the browser (search "ontology", then a targeted provenance search). Two talks drove this change: "Citation Needed: Provenance for LLM-Built Knowledge Graphs" (Daniel Chalef, Zep AI, AI Engineer World's Fair) and "Why Agentic Systems Need Ontologies" (Frank Coyle, UC Berkeley, AI Engineer), plus "Why Your AI Agents Get It Wrong: Ontology Explained" (Syed Humair) for the entity-resolution framing.

- Trust tiers on sources (the Zep/Graphiti lineage pattern: tag the source at ingestion, every derived fact inherits the tag). `node <id> artifact <label> --trust primary|secondary|anonymous`, or `trust <id> <tier>` later. A claim or edge can never carry a confidence above the ceiling of the tier of the artifact it cites: primary 1.0, secondary 0.8, anonymous 0.3, untiered artifact 0.6 (overridable in shapes.json). An anonymous forum post can no longer be written at conf 1.0, and anonymous evidence alone can never reach the 0.7 needed to resolve a hypothesis.
- Evidence rule: `supports` and `contradicts` run FROM the evidence artifact TO the hypothesis and `--src` must be that same artifact. Linking evidence from the entity it mentions, or citing one source while linking from another, is rejected. This is the fix for evidence linked from the wrong node.
- `check` warns about artifacts with no tier and audits old graphs against the new caps. `show` and JSON-LD export carry the tier.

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

## Live test (Groq free tier, openai/gpt-oss-20b)

First run (before trust tiers): 18 commands, all accepted first try, but the model gave the anonymous forum post conf 1.0 and linked evidence from the photo instead of from the source artifact.

Second run (after trust tiers and the evidence rule, same model, sources and zero temperature, with one correction round): round 1 wrote 13 commands, all rejected on usage because the model ordered the node arguments as `node <type> <id>`. Given the rejection messages back, round 2 wrote 16 commands, 14 accepted. The trust cap rejected the anonymous forum post at conf 0.4 (cap 0.3), including its `contradicts` edge, exactly the failure Ash reported. All evidence edges ran from the cited artifact, exactly the other failure. Final graph: `check` ok, no conflicts, the hypothesis carries two strong reported supports. New observation: the rejection messages are doing the teaching - the model corrected its own command order when shown them. The model did not re-record the forum claim at or under 0.3, though the loop allows it; low-value, but a prompt note could remind it.

## Limits

- Not run inside a live dsh session. The script, example and one Groq run were done; dsh skill discovery was not exercised here.
- The script enforces sources and finds conflicts; extraction, identity resolution and image reading stay with the model.
- Plain JSONL, fine to roughly 2,000 records.
