---
name: rules-as-tests
description: Use when a model keeps breaking a written invariant, when adding a "never do X" instruction to a prompt or AGENTS.md, or when starting an agent work packet. Replaces repeated prompt reminders with a check that fails, and sets the packet shape for bounded work.
---

# Rules as tests

Prompts drift. A check does not. Rules live in `.agents/rules/rules.json`, the runner is `node .agents/rules/rules.mjs`. Terms are fixed in the root `GLOSSARY.md`.

## Two strikes

1. A model breaks an invariant. Run `node .agents/rules/rules.mjs slip <rule-id> "what happened"`. If there is no rule yet, add one to `rules.json` first.
2. At the second slip the runner says so. Delete the reminder from the prompt or AGENTS.md. Keep the check. `promote-due` lists rules at two slips.
3. Run `node .agents/rules/rules.mjs check` before you finish a packet. Errors fail, warnings do not.

## Rule types

`forbid-regex` (a pattern in files), `max-bytes` (file budget), `glossary-avoid` (words the glossary says to avoid), `ontology-check` (runs `onto.mjs check` if a graph exists), `command` (any shell command, pass means exit 0).

## Packet shape

One packet is one outcome with: scope (files or dirs), a validation gate (the check or test that proves it), a stop condition (when to stop and report instead of widening). Do not mix data pipeline and UI work in one packet. Have a different model review the diff than the one that wrote it. See `docs/agent-packets.md`.

## Hooks

`.agents/rules/hooks.example.json` runs `check --hook` after file edits. In hook mode a failing rule exits 2 (block). See that file's header note on what is verified.
