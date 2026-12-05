# Ontology schema (full)

## Records in graph.jsonl (append-only, one JSON object per line)

| k | fields |
|---|---|
| node | id, type, label, (status for hypothesis), at |
| claim | node, key, value, src, conf, basis, at |
| edge | from, rel, to, src, conf, basis, (when), at |
| status | id, status (open, supported, refuted), at |
| trust | id, tier (primary, secondary, anonymous), at |

Append-only means history is kept. A correction is a new claim or a new status, never an edit. `conflicts` compares claim values per node and key.

## Confidence guide

- 0.9+: stated outright by a primary source, or directly visible.
- 0.7 to 0.8: strong secondary source, or two independent weak ones agreeing.
- 0.4 to 0.6: one weak key (name match, visual resemblance, ordering).
- below 0.4: rumour, forum post, guess worth recording so it is not rediscovered.

## Source trust tiers (enforced)

Tag every artifact at frame time with `--trust primary|secondary|anonymous` (or later with `trust <id> <tier>`). A claim or edge can never carry a confidence above the ceiling of the tier of the artifact it cites as `--src` (the Zep/Graphiti pattern: tag sources at ingestion, every derived fact inherits the tag). Defaults, overridable in shapes.json: primary 1.0 (raw files, official records you read directly), secondary 0.8 (catalogues, journalism, expert retelling), anonymous 0.3 (no author, no date, no accountability), unclassified 0.6 (artifact with no tier set). A src that is a bare URL or path, not a tracked artifact, is uncapped: add sources as artifact nodes so the caps bite. Consequence: anonymous evidence can never reach the 0.7 needed to resolve a hypothesis on its own.

## Evidence rule

`supports` and `contradicts` run FROM the evidence artifact TO the hypothesis, and `--src` must be that same artifact. Linking to a hypothesis from an entity node, or citing one source while linking from another, is rejected. This stops the two classic LLM mistakes: attaching evidence to the entity it mentions instead of the source it came from, and citing a strong source for a weak one.

## Suggested relations

Structure: `part_of`, `located_in`, `depicts`, `mentions`, `listed_in`, `derived_from`, `same_as` (always inferred until proven), `preview_of`.
Time: use `--when`; relations `before`, `during`, `records`, `occurred_at`.
Reasoning: `supports`, `contradicts` (from evidence node to hypothesis node).

## Good claim keys

`location`, `date`, `year_min`, `year_max`, `author`, `format`, `file_number`, `registered_region`, `name`, `role`. Keep keys lowercase snake_case so `conflicts` can match them.

## Scaling

Under about 2,000 records the JSONL file is fine for a model to query via the script. Beyond that, load it into SQLite or a graph database and keep the same record shapes.

## What this does not do

It does not extract entities for you, resolve identities, or read images. The agent does that and records the results with the right basis. The script only enforces sources, finds conflicts and keeps hypotheses honest.
