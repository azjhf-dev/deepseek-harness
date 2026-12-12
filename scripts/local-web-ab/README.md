# Local web reader A/B (Firecrawl Local vs self-hosted Jina Reader)

One-off comparison runner for the local web stack on branch
`build/searxng-firecrawl-local`. It fetches a list of ordinary public pages
through both readers, one request at a time, and reports success, body size,
and latency per page. This is not a bot-protection or bypass benchmark; keep
`urls.txt` to pages that allow being read, and keep the default 1s delay.

## Setup

```bash
# Reader 1: Firecrawl Local (pinned; see PIN.md at the repo root)
cargo install firecrawl-local --version 0.1.1
FIRECRAWL_CLOUD=off firecrawl-local serve        # http://127.0.0.1:3002

# Reader 2: self-hosted Jina Reader               # http://127.0.0.1:3000
docker run -d -p 3000:8081 ghcr.io/jina-ai/reader:oss
```

## Run

```bash
node scripts/local-web-ab/run.mjs
```

Prints one block per URL and a summary table, and writes `results.json` beside
this script. Flags (`--firecrawl`, `--jina`, `--urls`, `--delay-ms`,
`--timeout-ms`, `--out`) override the defaults; `--help`-style details are in
the header comment of `run.mjs`.

The same comparison works inside the harness without this script: flip the web
seam's `fetchProvider` between `firecrawl-local` and `jina-reader` (both
providers ship on this branch, disabled by default in the base bundle).
