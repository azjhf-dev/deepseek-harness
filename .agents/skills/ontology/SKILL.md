---
name: ontology
description: Use when investigating any question that spans many unlabeled, undated or disconnected sources (document sets, images, logs, web pages, datasets) and you need to link them, date them, find contradictions and test hypotheses. Keeps a sourced graph of entities, claims and hypotheses instead of free-form notes.
---

# Ontology: a sourced map of what you are investigating

Goal: one shared model of the topic, so every conclusion traces back to a source and contradictions show up instead of hiding in prose. Works for any topic. Store: `.ontology/graph.jsonl` in the working directory (set `ONTO_DIR` to move it). Tool: `node <this skill dir>/scripts/onto.mjs`. Full rules: `references/schema.md`; term mapping to PROV, schema.org, SKOS, FOAF: `references/vocab.md`. Worked example: `examples/worked-example.out`.

## Model (six node types, no more)

- `artifact`: a file, image, page, log, dataset, message. Anything you read or were given.
- `actor`: a person, group, organisation, account.
- `place`, `event`, `concept`: as named.
- `hypothesis`: a question you are testing. Status open, supported or refuted.

Facts are of two kinds:
- **claim**: `node.key = value`, one attribute with a source.
- **edge**: `from -relation-> to`, relation in snake_case (`depicts`, `listed_in`, `located_in`, `records`, `supports`, `contradicts`).

Every claim and edge MUST carry `--src` (artifact id, URL or file path; this is the PROV primary source), `--basis` (`observed` you saw it, `reported` a source says it, `inferred` you reasoned it) and `--conf` 0..1. An edge with no source is not allowed. Dates go in `--when` (ISO, partial is fine). Add `--by <who>` to record which tool or agent extracted it.

The script is a guardrail, not a notebook: a write that breaks a shape is REJECTED with the reason (missing source, wrong node types for a relation, `same_as` not inferred, inferred conf over 0.85, `same_as` over 0.6). Fix the record and retry. `check` audits the whole file. `resolve supported|refuted` is refused without an observed or reported edge at conf 0.7 or more. Shapes live in the script; override with `.ontology/shapes.json`.

## Loop

1. **Frame.** Add the question as one or more `hypothesis` nodes. Add every source you will use as an `artifact` with a trust tier (`--trust primary|secondary|anonymous`). Tag at ingestion: no fact derived from a source may exceed that source's ceiling (primary 1.0, secondary 0.8, anonymous 0.3, untiered 0.6).
2. **Extract.** Read a source, then record only what it states or shows: claims and edges, `observed` or `reported`. Do not merge entities by guess. Use two nodes plus an `same_as` edge (basis inferred) until evidence settles it.
3. **Link.** Look for shared keys across sources: names, ids, places, dates, file numbering, camera or format traits, order in a catalogue. A link from a weak key is `inferred`, conf at most 0.6.
4. **Check.** Run `check`, `conflicts` (same node and key, different values), `timeline` and `open`. `infer` shows implied links (for example `same_as` chains) to test, not to trust. A conflict is a finding. Resolve it by getting a better source, not by deleting a claim.
5. **Test.** Pick the hypothesis with the fewest `supports` edges and the cheapest check. Add `supports` or `contradicts` edges FROM the evidence artifact TO the hypothesis, with `--src` equal to that same artifact. `resolve <id> supported|refuted` only when an `observed` or `reported` edge with conf 0.7 or more backs it, so anonymous-tier evidence alone can never resolve one.
6. **Report.** `export` gives the graph as text. Say what is observed, what is inferred and what is still open. Name the weakest link.

## Commands

```
onto.mjs node <id> <artifact|actor|place|event|concept|hypothesis> <label> [--trust primary|secondary|anonymous]
onto.mjs trust <artifact> <primary|secondary|anonymous>
onto.mjs claim <node> <key> <value> --src S [--conf N] [--basis B]
onto.mjs edge <from> <relation> <to> --src S [--conf N] [--basis B] [--when T]
onto.mjs resolve <hypothesis> <supported|refuted|open>
onto.mjs show <id> | find <text> | conflicts | timeline | open | check
onto.mjs infer            # inverse, symmetric, transitive links, printed only, never stored
onto.mjs export [--format jsonld]   # JSON-LD with PROV/schema.org terms
```

## Rules

- Prefer many small sourced facts over one confident summary. Keep ids short and stable.
- Never upgrade `inferred` to `observed` yourself. Only a new source does that.
- Large inputs: read in slices, record as you go. Do not paste whole sources into the graph, cite them.
- With dsh code mode: call the script from `run_code` and print only `conflicts`, `open` or `show`, not the whole file.
- People: output sourced leads about public material. Do not identify a redacted or private person from appearance, and do not publish personal data. State the limit when a lead would need that.
- Vision, maps and reverse image search are your judgment steps. Record their result as `inferred` with the method in the claim text.
