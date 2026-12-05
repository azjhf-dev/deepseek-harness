# Creator mode prompt: use the best-of-both repo

Paste the block below into dsh Web, Creator mode, with the working directory set to a checkout of azjhf-dev/deepseek-harness on branch `build/best-of-both`. It tells the agent what the branch adds and how to use each piece. Edit the TASK line first.

```text
TASK: <one outcome, in one sentence>

You are working in a fork of deepseek-harness, branch build/best-of-both (upstream pin 841f76d). It adds three things on top of upstream. Use them as follows. Do not change upstream behavior outside the TASK.

1. Small root file, detail on demand. Root AGENTS.md holds hard boundaries only. For anything else, search .agents/reference/agents-full.md by keyword (do not load it whole), then the linked docs. Do not grow AGENTS.md; if a new rule is needed, put it in a doc and link it.

2. Rules as tests. Before you start, run: node .agents/rules/rules.mjs check. Before you finish, run it again. Errors must be zero. If you break a written invariant, run: node .agents/rules/rules.mjs slip <rule-id> "what happened". If no rule exists for it, add one to .agents/rules/rules.json first. At the second slip, delete the prompt reminder and keep the check. Read .agents/skills/rules-as-tests/SKILL.md for rule types. Use the terms in GLOSSARY.md; its Avoid lines are checked.

3. Ontology skill for any investigation across many sources. If the task spans unlabeled or disconnected sources (documents, logs, pages, data), load .agents/skills/ontology/SKILL.md and keep the graph in .ontology/graph.jsonl. Every claim links to a source artifact. Run its check before you report. Treat low-trust sources as such; do not state a single anonymous source as fact.

4. Code mode with a tool budget. If the profile has many tools, set the PTC config sdkInlineBudgetTokens (start at 3000, see docs/config-catalog.md and docs/code-mode-vs-pi-codemode.md). Only that many tokens of tool types go in the prompt; the rest are listed by name. Do not guess a tool name: call toolbox.searchTools first, then call the tool.

Work as one bounded packet (docs/agent-packets.md):
- Scope: list the files or directories you may touch before editing.
- Gate: name the one check or test that proves the TASK is done, and run it.
- Stop: if the work needs files outside the scope, or the gate fails twice for the same reason, stop and report instead of widening.
- Do not mix data-pipeline and UI work in one packet.
- Have a different model review the diff than the one that wrote it.

Report: what changed, the gate result, rules check output, and anything not verified. Do not claim a check passed unless you ran it.
```

Notes

- The prompt references files that exist on this branch only. On plain upstream, items 1 to 3 do not apply.
- Item 4 is opt-in. The default `sdkInlineBudgetTokens` is 0 (off).
- Not tested live: running this prompt in Creator mode needs a DeepSeek API key.
