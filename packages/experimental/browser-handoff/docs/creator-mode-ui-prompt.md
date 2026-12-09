# Creator mode prompt: build the browser handoff UI

Paste the block into dsh Web or Desktop, Creator mode, working directory a checkout of azjhf-dev/deepseek-harness on branch `build/builtin-browser` or `build/builtin-browser-on-best-of-both`. Needs a DeepSeek API key. Not yet run: this fork was built without one.

```text
TASK: Wire packages/experimental/browser-handoff into dsh as a Host plugin plus a Client plugin so the right-sidebar Browser tab gets Take over, Hand back and Annotate controls.

Read first: packages/experimental/browser-handoff/README.md and docs/SPEC.md, packages/client/ui-sidebar-browser/README.md, docs/subsystems/browser-use.md, and the dsh-doc skill references host-plugin.md and ui-plugin.md. Do not change upstream behavior outside the TASK. Do not edit src/control.ts, src/annotation.ts or src/annotator-page.js without a failing test first.

Scope (list these before editing): packages/experimental/browser-handoff/** (new host and client entries), packages/client/ui-sidebar-browser/src/** (toolbar slot only), and the Web profile patch that enables them.

Build:
1. Host plugin: one ControlRegistry per live Session; attach HandoffBridge to the CDP page shared with the Playwright MCP provider in attach mode; wrap provider tool calls with guardBrowserTool and return its message as the tool result when refused; call beginTurn at each agent turn start; expose take-over, hand-back, annotate-toggle and tray operations to the Client.
2. Client plugin: toolbar buttons (Take over / Hand back with a held-time counter, Annotate, camera) on the Browser tab; annotation chips with remove in the composer dock; on send, append renderPackets(tray.drain(), control.consumeNote()) to the user message and attach screenshots through the attachment service. Route all visible text through the locale service; inherit the host theme.
3. Keep subagent browser use off by default.

Gate: node ./node_modules/.bin/vitest run on the browser-handoff tests plus a new client spec for the toolbar state machine; DSH_BROWSER_EXECUTABLE=<chrome> for tests/bridge.e2e.ts. Stop if the gate fails twice for the same reason or the work needs files outside the scope. Report what changed, gate output, and anything not verified.
```
