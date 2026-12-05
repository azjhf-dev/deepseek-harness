# Ontology schema (full)

## Records in graph.jsonl (append-only, one JSON object per line)

| k | fields |
|---|---|
| node | id, type, label, (status for hypothesis), at |
| claim | node, key, value, src, conf, basis, at |
| edge | from, rel, to, src, conf, basis, (when), at |
| status | id, status (open, supported, refuted), at |

Append-only means history is kept. A correction is a new claim or a new status, never an edit. `conflicts` compares claim values per node and key.

## Confidence guide

- 0.9+: stated outright by a primary source, or directly visible.
- 0.7 to 0.8: strong secondary source, or two independent weak ones agreeing.
- 0.4 to 0.6: one weak key (name match, visual resemblance, ordering).
- below 0.4: rumour, forum post, guess worth recording so it is not rediscovered.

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
