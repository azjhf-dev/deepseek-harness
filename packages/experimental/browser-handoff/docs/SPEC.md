# Built-in browser spec and build status

Sources fetched 2026-12-09. Kimi: https://www.kimi.com/code/docs/en/kimi-code-desktop/built-in-browser.html , https://www.kimi.ai/academy/kimi-code-built-in-browser . Antigravity: https://antigravity.google/docs/browser/ , https://antigravity.google/docs/commands/browser/ , https://antigravity.google/docs/screenshots/ , https://antigravity.google/docs/ide/browser-recordings/ . dsh: `docs/subsystems/browser-use.md`, `packages/client/ui-sidebar-browser/README.md`.

Status: **done** = in this package and tested; **core** = logic done, no UI; **todo** = not built.

| Capability | Kimi Code Desktop | Antigravity | This fork |
|---|---|---|---|
| Browser tab beside the conversation | right panel, per session | side panel | exists upstream (`ui-sidebar-browser`) |
| Agent read, click, type, fill, select, scroll, screenshot | yes | yes | exists upstream (Playwright MCP, attach mode) |
| "Agent is controlling this tab" indicator | tab label | cursor icon, status pill | **done** (page pill) |
| Human take over, agent stops | Take over button, timer | red Stop button | **core** (`takeOver`, held time) |
| Hand back, agent resumes next turn with a note | continue the chat | "Signed in, continue" | **core** (`handBack`, `beginTurn`, note in composer block) |
| Tool calls refused while human drives | yes | yes | **core** (`guardBrowserTool`) |
| Annotate element: hover, click | yes | comment on selected text | **done** |
| Annotate region by drag, screenshot required | yes | region comment on screenshot | **done** |
| Comment, optional element screenshot | yes | camera button | **done** |
| Several annotations per turn | yes | pending comments | **done** (max 8) |
| Add to composer | yes | sent with next message | **core** (`renderPackets`) |
| Element details (CSS classes, styles) | yes | no | **done** |
| Secrets withheld from annotations | not documented | payment/sign-in masked in screenshots | **done** for inputs and attributes; screenshot masking **todo** |
| Sign-in and payment pages refused to agent | no | yes | **core** |
| Per-site allow list | not documented | allow/ask/deny rules | **core** (allow list), ask/deny UI **todo** |
| Subagent use is opt-in | yes, off by default | each subagent owns its tab | **core** (opt-in), per-subagent tabs **todo** |
| Animated agent cursor | no | yes | todo |
| Recordings (WebM/MP4) | no | yes | todo |
| Console and network logs to the agent | no | yes (sanitized) | todo (Chrome DevTools MCP already offers them) |
| Device toolbar, history, downloads, clear data | yes | partial | todo |
| Real-browser bridge with existing logins | WebBridge / Browser Extension | Chrome via DevTools MCP | upstream `attach` mode covers it |
| UI toolbar (Take over, Hand back, Annotate) | yes | yes | written, **unverified** (no desktop build): `BrowserBody.tsx`; camera button not built |
| Main-process service owning registry, bridge, tray | internal | internal | written, **unverified**: `apps/desktop/src/browser-handoff-main.ts`; core and CDP adapter tested on real Chrome |
| Annotation into the composer | yes | yes | written, **unverified**: `insertQuote` with a readable chip, full bounded packet on send |

## Next build steps, in order

1. Build and run the desktop app on Node 24 and fix whatever the blind wiring breaks.
2. Add the control route from the Sidebar toolbar to the Host registry (`getHostGuard()`), so Take over and Hand back reach the plugin that now gates the agent's tool calls. The Host plugin (`src/host.ts`) and the Remote route (`src/remote.ts`, `ui-sidebar-browser` client call) are now written, unverified. What remains is building them.
3. Screenshot masking for sign-in and payment frames; agent cursor; recordings.
