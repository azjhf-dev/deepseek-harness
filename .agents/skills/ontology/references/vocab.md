# Reusing existing vocabularies

Reuse standard terms where one fits, so the graph exports cleanly and nobody invents a new word for an old idea.

| Here | Standard term |
|---|---|
| artifact | prov:Entity (schema:CreativeWork for documents and images) |
| actor | prov:Agent (schema:Person or schema:Organization; foaf:Person, foaf:Organization) |
| place | schema:Place |
| event | schema:Event (prov:Activity when it produced an artifact) |
| concept | skos:Concept |
| hypothesis | prov:Entity with an `ex:status` |
| claim/edge `src` | prov:hadPrimarySource |
| `--by` | prov:wasAttributedTo |
| `derived_from` | prov:wasDerivedFrom |
| `same_as` | owl:sameAs (kept inferred until a source states identity) |
| `part_of` / `has_part` | schema:isPartOf / schema:hasPart |
| `located_in` / `contains` | schema:containedInPlace / schema:containsPlace |
| `depicts` | schema:about (images) |
| `same type, broader/narrower` | skos:broader / skos:narrower |

`onto.mjs export --format jsonld` writes nodes with these types and puts provenance, basis and confidence on each statement.

## OWL-lite rules that `infer` applies

- inverse: `depicts` has `depicted_in`, `listed_in` has `lists`, `records` has `recorded_by`, `located_in` has `contains`, `part_of` has `has_part`, `derived_from` has `source_of`.
- symmetric: `same_as`.
- transitive: `same_as`, `located_in`, `part_of`, `derived_from`.

Derived links are printed, never stored, with confidence capped at 0.6. Add one to the graph only after a source supports it.

## Guardrail placement (after the Coyle talk, "Ontologies as Guardrails for Agents")

Put checks between steps of the agent loop: shape check the input before a tool runs, validate the meaning of the output after. Here the check sits at the write: `claim`, `edge` and `resolve` validate before they append. To check tool results the same way, parse the result into claims and edges and let the script accept or reject them. This is a pattern, not a dsh hook: nothing in the harness calls the script automatically.
