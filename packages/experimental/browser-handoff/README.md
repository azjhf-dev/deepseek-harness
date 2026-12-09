---
description: "Experimental shared-tab control (agent, human take-over, hand-back) and element annotation packets for the dsh built-in browser."
kind: "package-library"
---

# @deepseek-ai/dsh-experimental-browser-handoff

> Fork status: this package exists only on `azjhf-dev/deepseek-harness`. It is not in upstream `deepseek-ai/deepseek-harness`.
> It is a fork addition, not a plan to send upstream. English only; the repo's `README.zh.md` and `README.i18n.yaml` pairing files are not generated (see Known limits).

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

Feature-by-feature comparison with Kimi Code Desktop and Antigravity, including what is not built yet: [docs/SPEC.md](docs/SPEC.md).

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
pnpm vitest run packages/experimental/browser-handoff/tests/control.spec.ts packages/experimental/browser-handoff/tests/annotation.spec.ts
DSH_BROWSER_EXECUTABLE=/usr/bin/google-chrome pnpm vitest run packages/experimental/browser-handoff/tests/bridge.e2e.ts
```

Last run (Chrome 157, Playwright core 1.61.1, Vitest 4.1.11, Node 22 in a scratch install): 18 passed. The end-to-end test drives real Chrome through hover, click, typing and the Add button for an element, a region and a password input, and checks the packets, the withheld secrets and the control-state refusals.

## Dependencies

`playwright-core@1.61.1` as a dev dependency only. It is already in the upstream lockfile (same integrity hash), has no install scripts and no dependencies, carries SLSA provenance, and is published by Microsoft's Playwright maintainers. Nothing else is new.

## Known limits

- **Not wired into the app yet.** There is no Cordis plugin, no client toolbar and no host-to-client channel. The sidebar tab still has no Take over, Hand back or Annotate buttons, and the composer does not receive the rendered block. The next step is a client plugin on `ui-sidebar-browser` plus a Host service that owns the `ControlRegistry` and the bridge. See [docs/SPEC.md](docs/SPEC.md).
- **Not built with Creator mode.** Creator mode needs a DeepSeek API key and a running app. This package was written by hand against the repo's conventions and the `dsh-doc` skill's plugin guidance.
- **Not run in the full monorepo.** The repo wants Node 24 and pnpm 11 and a full install. The tests ran in a small scratch install on Node 22, and `tsc --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes` passes on `src/`. `pnpm-lock.yaml` is unchanged because the lockfile was not regenerated; run `pnpm install` before `pnpm run hygiene`.
- No `README.zh.md`, `README.i18n.yaml` or locale files, so the repo's `doc-sync` and translation-pairing gates will flag this package until they are added.
- Agent cursor animation, recordings, parallel per-subagent tabs, device toolbar, history and downloads UI are not built.
