# PIN — build/searxng-firecrawl-local

Pinned versions for everything this branch adds or recommends. Update this
file when any pin moves.

## Upstream base

- Repo: `deepseek-ai/deepseek-harness` (forked as `azjhf-dev/deepseek-harness`)
- Branch point: upstream `master` @ `841f76d3c` (`release(dsh): 0.2.3-alpha.3`)

## External components

| Component | Pin | Why |
|---|---|---|
| Firecrawl Local | crate `firecrawl-local` **0.1.1** (`cargo install firecrawl-local --version 0.1.1`) | New crate (first release 2026-11); pin so behavior stays reproducible |
| SearXNG | image `searxng/searxng:2026.11.23-a7163d091` (`sha256:a7fc607aa6723f5a8982105bcc5ffba4d1b9fc7c6922a31a88d6e4cba49ef12a`) | Same digest the sanitized `azjhf-dev/sharp-search` fork (branch `sanitized-v1.2.0`) runs; its `searxng/settings.yml` enables the JSON format |
| Jina Reader (OSS) | image `ghcr.io/jina-ai/reader:oss`; fork `azjhf-dev/jina-reader-local` pins source `a9c8d46` (v0.5.0) | Baseline reader for the A/B |

## Defaults the code assumes

- SearXNG on `http://127.0.0.1:8888` (sharp-search container port)
- Firecrawl Local `serve` on `http://127.0.0.1:3002`, run with `FIRECRAWL_CLOUD=off`
- Jina Reader HTTP/1.1 port mapped to `http://127.0.0.1:3000`
