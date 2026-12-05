# Agent work packets and cross-model review

Practice taken from a public write-up of an AI-assisted monorepo (r/ChatGPTCoding, Dec 2026, self-reported numbers): small bounded packets, and a reviewer that is a different model from the author.

## Packet template

```
Outcome:    one concrete result
Scope:      files or dirs the packet may touch
Gate:       the command that must pass (include: node .agents/rules/rules.mjs check)
Stop:       when to stop and report instead of widening scope
Author:     model that implements
Reviewer:   a different model that reviews the diff
```

## Rules of thumb

- Step one in a parallel session: `git status` and the real HEAD. Do not assume `origin/main` is current.
- A packet that spans two subsystems gets split.
- Unknown is not zero. Missing, stale and unsupported stay separate states (enforced by the `unknown-is-not-zero` rule).
- Role split by model is a suggestion, not a measured result. Pick the author and reviewer by your own tests.
