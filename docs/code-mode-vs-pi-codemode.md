# Code mode in dsh (PTC) compared with pi's `codemode`

Fork note: this branch adds docs and one preset only. No engine code changed and nothing was built or run here.
Upstream commit: 841f76d (0.2.3-alpha.3). Pi reference: earendil-works/pi `packages/codemode` and `packages/coding-agent/docs/codemode.md`.

dsh already ships code mode as "PTC mode" (`packages/core/tool-registry-ptc`). Enable it with
`dsh --patch apps/cli/config/examples/ptc.yml` (or `ptc-tuned.yml` here).

## Mapping

| Idea | pi codemode | dsh PTC |
| --- | --- | --- |
| Entry tool | `codemode` (JS body) | `run_code` (erasable TypeScript body) |
| Sandbox | QuickJS in WASM, no fs/net/timers | Node child process under dsh file sandbox policy |
| Tools as functions | `tools.<name>(args)` | `tools.<name>(args)` from a generated typed SDK |
| Parallel calls | yes | yes, `maxParallelSubCalls` (default 10) |
| Only output returns | `text()`, return value | `inspect(...)`, output size capped |
| State between runs | `store(key, v)` / `load(key)` | `persistent-in-memory` REPL per Agent (default); lost on reset, never restored from Session |
| Hide direct tools | `codemode.mode: only` | `ptc.yml` (native registry disabled) |
| Call budget | timeout | timeout plus `maxSubCallsPerMinute` allowance |
| Tool discovery | `searchTools`, `describeTool`, `describeNamespace`, `inlineBudget` (3000 tokens) | none: full SDK is placed in the system prompt |
| Approvals/guards on nested calls | per tool | nested calls keep approvals, guards, dispatch logs |

## Gaps in dsh versus pi

1. No lazy tool discovery. The whole SDK is in the prompt, so prompt cost grows with tool count (many MCP tools). Pi caps declarations with `inlineBudget` and lets scripts search the rest.
2. No QuickJS/WASM option. PTC confinement depends on dsh's process sandbox policy, not an in-VM capability model.
3. No `on` mode (direct tools and code mode side by side) via config in the shipped example; the PTC root replaces direct calls. A named program tool via `new PtcToolRegistry(ctx, { name, ... })` is the supported way to mix them.

## Proposed follow-up (not implemented)

A `searchTools` / `describeTool` binding plus an SDK token budget in `tool-registry-ptc`, mirroring pi. It touches SDK generation (`src/ptc.ts`, `src/ts-types.ts`) and the `tools:sdk` prompt section, and needs the full test suite, which was not run here.

## Untested

Preset not loaded on a live dsh. Token savings (the 2.3M to 660K claim from the source post) are unverified.
