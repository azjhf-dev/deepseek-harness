# AGENTS.md

DeepSeek Harness is an all-plugin Cordis agent harness. Read [docs/architecture.md](docs/architecture.md) before changing `packages/`; follow [docs/AGENTS.md](docs/AGENTS.md) for documentation.

Full original rule text, package map and command list: [.agents/reference/agents-full.md](.agents/reference/agents-full.md). Search it by keyword when a rule below is not enough. Do not load it whole.

## Hard boundaries

- Public APIs are pre-stable; update every consumer. Never move, overwrite, or delete committed Session format generations; SQLite uses monotonic `SCHEMA_VERSION`. See [status](docs/session-format-status.md) and [persistence type changes](docs/cookbook/reviewing-persistence-type-changes.md).
- Record each externally perceptible breaking change in an [upgrade guide](.agents/skills/dsh-create-upgrade-guide/SKILL.md).
- Only `dsh` profiles launch supported Node apps. No package bins, demos, or SDK argv escapes ([rule](docs/architecture.md#application-launch)).
- Never commit credentials. Real-API tests read `DEEPSEEK_API_KEY` and root `.env` ([testing.md](docs/testing.md)).
- Never bypass test failures or the product sandbox. If a command fails because the sandbox blocks credentials, network, or IPC, retry unchanged with the narrowest host escalation.
- Ban the words `prove` + `nance` together ([rule](.agents/notes/implemented/process/2026-08-26-ban-ambiguous-origin-label.md)).
- Archived Agent Notes are frozen. Write a note only for durable decision rationale.
- `CLAUDE.md` symlinks `AGENTS.md`; edit the real file.

## Commands

```sh
pnpm install          # node ^24.22.3 || >=26.13.1
pnpm run test         # unit tests (CI gate is test:coverage, per-file 100%)
pnpm run test:snapshot  # keyless recorded-session replay; -t <name>
pnpm run typecheck | lint | duplication
pnpm run build:artifacts   # while developing; run build:check or build before claiming done
pnpm run doc-sync     # documentation gates; test:docs is the quick check
pnpm dsh --profile headless "task"   # needs DEEPSEEK_API_KEY
node .agents/rules/rules.mjs check   # rules-as-tests
```

Before pushing, follow [dsh-pre-push-checks](.agents/skills/dsh-pre-push-checks/SKILL.md) and report only commands run. Match checks to the change; do not run the full suite by default. CI owns exhaustive coverage.

## Conventions

- ESM only. Package names across packages, `.ts` in local relative imports. Packages are `@deepseek-ai/dsh-<name>` at `packages/<group>/<pkg>/`.
- Registrations go through `ctx.effect()` / `ctx.on()`. Waterfall listeners MUST call `next()`. New behavior goes on documented extension points, not `agent-loop`.
- Typed events use declaration merging. Switch on discriminant tags; closed unions end in `assertNever`.
- Anything that reaches a model request must be reconstructable from the session log (new model-visible input needs a session event).
- Defaults are an explicit `resolve(request): Spec` step, never a hidden `?? default` in `run()`. No hardcoded tunables in plugins: use validated `Config` fields. Misconfiguration fails loud.
- Opaque cross-boundary ids are branded. Validate at parser, config, model/tool JSON, durable, worker, process, and wire boundaries only; trust TypeScript elsewhere.
- No new `as unknown`. Typed `HarnessError` for expected failures ([dsh-error-handling](.agents/skills/dsh-error-handling/SKILL.md)). Empty `catch` names the error and why.
- Comments stay local and state contracts, not history. Use direct, concrete terms ([dsh-prose-standard](.agents/skills/dsh-prose-standard/SKILL.md)).
- Client UI copy goes through typed locale dictionaries; sentence case ([dsh-client-ui-ux](.agents/skills/dsh-client-ui-ux/SKILL.md)).
- Tests describe behavior. Every non-trivial user-visible change updates a keyless snapshot; agent-loop or `SessionEventMap` changes update both SDKs' expected outputs ([testing.md](docs/testing.md)).
- PR: one `kind/*` label, all material `area/*`; describe with [dsh-pr-description](.agents/skills/dsh-pr-description/SKILL.md). Rebase with `rerere.enabled`; rewrites use `--force-with-lease`, never `--force`.
- Files end with exactly one trailing newline (`git diff --check`).

## Review

Self-review against [DSH Core Guidelines](docs/core-guidelines/README.md). Read [docs/defensive-patterns/README.md](docs/defensive-patterns/README.md) before changing a package surface, remote service, client state, Session behavior, or lifecycle, concurrency, subprocess, and teardown code. Docs accompany every code change; `strict: true`, JSDoc on exports ([docs/AGENTS.md](docs/AGENTS.md)).

`vendor/` is pinned source ([vendor/README.md](vendor/README.md)); update only via its sync procedure.
