---
description: "Experimental shared-tab control (agent, human take-over, hand-back) and element annotation packets for the dsh built-in browser."
kind: "package-library"
---

# @deepseek-ai/dsh-experimental-browser-handoff

English | [中文](README.zh.md)

> Fork status: this package exists only on `azjhf-dev/deepseek-harness`. It is not in upstream `deepseek-ai/deepseek-harness`.
> It is a fork addition, not a plan to send upstream.

## Which branch is which

Two integration branches carry the same package, byte for byte. Only the base differs.

| Branch | Base | Use it when |
|---|---|---|
| `build/builtin-browser` | upstream `master` at `841f76d` (release 0.2.3-alpha.3) | You want upstream dsh plus the browser handoff, nothing else. |
| `build/builtin-browser-on-best-of-both` | `build/best-of-both` (itself on upstream `841f76d`) | You want the rules-as-tests, ontology skill, 3k tool budget and trimmed AGENTS.md as well. |

The package lives at `packages/experimental/browser-handoff/` on both. Upstream pin: `841f76d3c5` for both. Do not rebase onto a newer upstream without re-running the tests below.

## What it does

dsh already has two browser halves that do not talk to each other: the right-sidebar Browser tab for humans (`ui-sidebar-browser`) and the agent browser-use providers (Playwright MCP, Chrome DevTools MCP, Stagehand). This package is the glue that Kimi Code Desktop and Antigravity both have.

1. **Control state** (`ControlRegistry`). One driver per tab: `agent` or `human`. Take over stops the agent for the rest of the turn; hand back queues a note; the agent may act again only when the next turn begins. Subagents are refused unless `allowSubagents` is set (Kimi parity, off by default). Sign-in and payment hosts (Google, Microsoft, Apple, Okta, Auth0, Stripe, PayPal, Adyen, Braintree, Google Pay) are always refused for agent navigation (Antigravity parity), as are non-HTTP(S) schemes and anything off an optional allow-list.
2. **Tool guard** (`guardBrowserTool`). Decides whether one `mcp__playwright-mcp__*` call may run. While the human drives it refuses every browser tool, reads included, since the human may be typing a secret.
3. **Annotation packets** (`buildPacket`, `AnnotationTray`, `renderPackets`). Selector, tag, classes, text, scrubbed HTML, a short list of computed styles, rect, page URL and title, comment, optional screenshot handle. Hard size limits, at most 8 per turn. Password, hidden, email, phone, number and card-autofill inputs have text and HTML withheld. Secret-looking attributes (`value`, `on*`, `data-token*`, ...) and query parameters are dropped or redacted. The rendered block tells the model page data is untrusted and escapes angle brackets so a page cannot close the block.
4. **Page annotator** (`src/annotator-page.js`, injected by `HandoffBridge`). Hover highlight, click to pick an element, drag to pick a region (screenshot required), comment box, "Add to composer", Escape to cancel, and a status pill ("Agent is controlling this tab" / "You are controlling this tab"). Closed shadow root, no network, frozen `window.__dshAnnotator`.
5. **Bridge** (`HandoffBridge`). Works on anything shaped like a Playwright `Page`: exposes the binding, injects the annotator on every navigation, takes the screenshot clip and builds the packet.
6. **Host plugin** (`@deepseek-ai/dsh-experimental-browser-handoff/host`, `src/host.ts`). Cordis wiring around `HostGuard` (`src/host-logic.ts`): on `tools/pre-execute` it denies `mcp__playwright-mcp__*` calls the guard refuses; on `agent/pre-step` it starts a new turn when a user message is present and appends the queued hand-back note as a `browser-handoff` notice. One `ControlRegistry` per Session, one tab (`agent-browser`). `HostGuard` is unit-tested (5 tests); the Cordis wiring is not compiled or run.

Feature-by-feature comparison with Kimi Code Desktop and Antigravity, including what is not built yet: [docs/SPEC.md](docs/SPEC.md).

## Design decisions (made without asking Ash, per his standing rule)

**react-grab: skipped.** aidenybai/react-grab (MIT, 7.7k stars) clears the 1k "use as base" bar, but it is a React dev-dependency that copies element and React-component context for the developer's own app. It cannot annotate an arbitrary page the agent or the user visits, has no comment/region/screenshot packet and no hand-off. Using it as the base would mean rebuilding everything around it. Ideas were taken from it (element context shape); no code. agentation (5.6k stars) was avoided: PolyForm Shield is not an open-source license. Overridable if Ash disagrees.

**Tab sharing: separate agent browser, not a CDP proxy.** Options were (a) expose the Sidebar guest to the agent's Playwright MCP over a loopback CDP endpoint or proxy, or (b) let the agent keep its own browser and keep the Sidebar for the human.
- (a) Electron's `remote-debugging-port` exposes every WebContents, including the app window, to any local process. A filtering proxy must emulate browser-level CDP (Target.* domains) well enough for Playwright to attach, and break-proofing that across Electron and Playwright upgrades is the ongoing cost. Security surface plus maintenance.
- (b) Uses what upstream already ships (Playwright MCP launching or attaching to its own Chrome). `HandoffBridge` and `guardBrowserTool` work on that Playwright page unchanged; this is the path the real-Chrome tests exercise. Take over and hand back gate the agent's tool calls, and the in-page status pill and annotator are injected into that browser. The Sidebar tab stays the human's browser, with the same annotator through `DebuggerPage`.
- Chosen: (b). Cost: the agent and the Sidebar guest are not literally one tab, so the human takes over by using the agent's (headed) browser window, not the Sidebar tab. If a literal shared Sidebar tab is wanted later, (a) can be added behind an opt-in flag without changing the core.

## Use it

```ts
import { AnnotationTray, ControlRegistry, HandoffBridge, guardBrowserTool, renderPackets } from '@deepseek-ai/dsh-experimental-browser-handoff'

const control = new ControlRegistry()
const tray = new AnnotationTray()
const bridge = new HandoffBridge(page, { control, tray, tabId, newId, saveScreenshot })
await bridge.attach()          // page: a Playwright Page on the shared CDP browser
control.beginTurn()            // call at the start of every agent turn
control.takeOver(tabId)        // Take over button
await bridge.setAnnotating(true)  // Annotate button
// before each agent browser tool call:
const verdict = guardBrowserTool(control, tabId, toolName, args)
// when the user sends the next message:
const text = renderPackets(tray.drain(), control.consumeNote())
```

To share one browser between the human tab and the agent, run the Playwright MCP provider in `attach` mode (`--cdp-endpoint`), which upstream already supports and reserves for one Session, and point the bridge's Playwright at the same endpoint.

## Tests

```sh
pnpm vitest run packages/experimental/browser-handoff/tests/control.spec.ts packages/experimental/browser-handoff/tests/annotation.spec.ts packages/experimental/browser-handoff/tests/host-logic.spec.ts
DSH_BROWSER_EXECUTABLE=/usr/bin/google-chrome pnpm vitest run packages/experimental/browser-handoff/tests/bridge.e2e.ts packages/experimental/browser-handoff/tests/electron-adapter.e2e.ts
```

Last run (Chrome 157, Playwright core 1.61.1, Vitest 4.1.11, Node 22 in a scratch install): 24 passed. `tests/electron-adapter.e2e.ts` runs the Electron CDP adapter (`DebuggerPage`) against real Chrome through a Playwright CDPSession wrapped in the `webContents.debugger` shape, and checks that a binding call without the per-attach nonce is ignored. The end-to-end test drives real Chrome through hover, click, typing and the Add button for an element, a region and a password input, and checks the packets, the withheld secrets and the control-state refusals.

## Dependencies

`playwright-core@1.61.1` as a dev dependency only. It is already in the upstream lockfile (same integrity hash), has no install scripts and no dependencies, carries SLSA provenance, and is published by Microsoft's Playwright maintainers. The Host plugin adds peer dependencies on `@deepseek-ai/cordis`, `dsh-agent`, `dsh-llm`, `dsh-tools` and `schemastery`, all already in the monorepo (workspace links, so the lockfile needs a refresh).

## Known limits

- **Desktop wiring is written blind.** The main-process module (`apps/desktop/src/browser-handoff-main.ts`), IPC channels, preload bridge, `ui-sidebar-browser` frame/controller/toolbar/composer sink and four locale keys per language exist as source, but they were never compiled or run: the repo needs Node 24, pnpm 11 and a full install, and there is no desktop to launch here. Only the core package and the CDP adapter (against real Chrome) are tested. Expect type or lint errors on the first real build. The new locale keys are machine-translated in ja/es/fr/de/ru/pt and zh; a native reader should check them.
- **The toolbar-to-Host route is written, never built.** `src/remote.ts` is a Typert Remote service (`ctx.remote.browserHandoff`, methods `setDriver` and `getState`) over the same registry the guard reads. `ui-sidebar-browser` mounts its generated `/remote` client and calls it from Take over / Hand back. Unverified points: the Typert generator must pick the service up (it may need to be exported from the package entry, and `lib/typert.*` files are generated at build), the `ctx.remote.$mount` call is modelled on `api-remotes`, and neither plugin is added to any bundle `cordis.patch.yml` (add `@deepseek-ai/dsh-experimental-browser-handoff/host` and `.../remote-service` to a Host bundle to enable it). Hand back sends no note yet (the toolbar has no text field). On the web carrier the Annotate button shows but does nothing. `allowSubagents` is accepted but every caller is treated as the main agent.
- **Dependency edits need a lockfile refresh.** `apps/desktop` and `ui-sidebar-browser` gained workspace dependencies (this package, and `ui-conversation`). `pnpm-lock.yaml` is unchanged.
- **Not built with Creator mode.** Creator mode needs a DeepSeek API key and a running app. This package was written by hand against the repo's conventions and the `dsh-doc` skill's plugin guidance.
- **Not run in the full monorepo.** The repo wants Node 24 and pnpm 11 and a full install. The tests ran in a small scratch install on Node 22, and `tsc --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes` passes on `src/`. `pnpm-lock.yaml` is unchanged because the lockfile was not regenerated; run `pnpm install` before `pnpm run hygiene`.
- `README.zh.md` is a hand-written translation and `README.i18n.yaml` holds its pairing hashes; a native reader should review the Chinese.
- Agent cursor animation, recordings, parallel per-subagent tabs, device toolbar, history and downloads UI are not built.
