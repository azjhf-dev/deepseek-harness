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
| Tool discovery | `searchTools`, `describeTool`, `describeNamespace`, `inlineBudget` (3000 tokens) | none upstream; `toolbox.searchTools`/`describeTool` + `sdkInlineBudgetTokens` on this branch |
| Approvals/guards on nested calls | per tool | nested calls keep approvals, guards, dispatch logs |

## Gaps in dsh versus pi

1. No lazy tool discovery. The whole SDK is in the prompt, so prompt cost grows with tool count (many MCP tools). Pi caps declarations with `inlineBudget` and lets scripts search the rest.
2. No QuickJS/WASM option. PTC confinement depends on dsh's process sandbox policy, not an in-VM capability model.
3. No `on` mode (direct tools and code mode side by side) via config in the shipped example; the PTC root replaces direct calls. A named program tool via `new PtcToolRegistry(ctx, { name, ... })` is the supported way to mix them.

## Implemented on this branch: tool discovery (gap 1)

New config `sdkInlineBudgetTokens` on `@deepseek-ai/dsh-tool-registry-ptc` (default `0`, which keeps today's behavior: every tool declared).

When set above 0:
- Full TypeScript declarations are emitted in name order until the budget (characters / 4) is used. The rest are listed by name only in the SDK section and stay callable as `tools.<name>(args)` (loosely typed).
- Programs get a second global, `toolbox`:
  - `await toolbox.searchTools({ query, limit? })` returns `{ name, description }[]`, ranked by word overlap (name matches count more). Simpler than pi's BM25.
  - `await toolbox.describeTool({ name })` returns `{ name, description, declaration }` or `null`.
- Object arguments are used because dsh bindings take one JSON argument.

```yaml
- id: tool-registry-ptc
  disabled: false
  config:
    sdkInlineBudgetTokens: 3000   # pi's default inlineBudget
```

Code: `src/config.ts`, `src/ts-types.ts` (`renderToolsSdk` options, `searchToolSchemas`, `renderToolDeclaration`), `src/ptc.ts` (the `toolbox` binding), `src/index.ts`.

## Tested and untested

- Ran: vitest for `packages/core/tool-registry-ptc` (243 tests; new specs `tests/tool-search.spec.ts` and the budget cases in `tests/ts-types.spec.ts`; the config-default assertion in `run-code.spec.ts` updated). Pure rendering and search logic only.
- Not run: `tsc` project build (needs the full monorepo build), lint, snapshot and e2e suites, the `config-catalog` generator (that block was edited by hand), a live dsh session with a model calling `toolbox`. A runtime test (`ptc-runtime-node/tests/multi-namespace.spec.ts`) confirms the Node runtime accepts a second binding namespace and a program can call both. The full registry path with a real model is not exercised.
- The 2.3M to 660K token claim from the source post is unverified.
