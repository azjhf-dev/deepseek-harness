---
description: "SearXNG search backend for ctx.web: how deployments point web_search at a self-hosted SearXNG instance."
kind: "package-reference"
---

# @deepseek-ai/dsh-web-search-searxng

English | [中文](README.zh.md)

## Summary

`dsh-web-search-searxng` lets models search the web through a self-hosted [SearXNG](https://docs.searxng.org/) instance instead of a provider API. Choose it when a deployment wants search without an API key or per-search charge; SearXNG is a metasearch engine, so every query still goes to the upstream engines the instance is configured with, and their rate limits apply. The instance needs the `json` search format enabled; the provider fails with a named error when it answers HTML.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

## Use this package

Load the package in a composition that already mounts the web service; it registers the `searxng` search provider, and `web_search` uses it once the web seam's `searchProvider` selects it.

### When to choose it

Choose this package when search should run without a search vendor account: a SearXNG container on the same host (or network) answers `GET /search?q=...&format=json`, and this provider maps the result list onto the seam's normalized sources. It pairs with a local fetch provider (`dsh-web-fetch-firecrawl-local` or `dsh-web-fetch-jina-reader`) for a fully self-hosted web stack.

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-search-searxng'
- name: '@deepseek-ai/dsh-tool-web'
```

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `http://127.0.0.1:8888` | SearXNG instance base URL; `/search` is appended |
| `timeoutMs` | `30000` | Request timeout (ms) |
| `maxResponseBytes` | `1000000` | Response body size cap |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | `User-Agent` sent to the instance |
| `categories` | — | Optional SearXNG `categories` parameter, forwarded unchanged |
| `engines` | — | Optional SearXNG `engines` parameter, forwarded unchanged |
| `language` | — | Optional SearXNG `language` parameter, forwarded unchanged |

Pin the provider so it wins selection:

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    searchProvider: searxng
```

### SearXNG setup

Any SearXNG instance with the JSON format enabled works. The sanitized [sharp-search](https://github.com/azjhf-dev/sharp-search) container runs one on the default port (`searxng/settings.yml` there enables `json` and removes the Brave engines, whose relative redirects break result URLs). A standalone instance works the same:

```bash
docker run -d -p 8888:8080 searxng/searxng
# enable `json` under search.formats in its settings.yml
```

### Failures and recovery

A stopped instance or a non-2xx answer fails the search as `WEB_PROVIDER_ERROR`; a non-JSON answer names the `json` format misconfiguration. The tool stays registered either way, per the seam's stable-registration rule.

-----

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: config schema, assertions, registration |
| [`src/provider.ts`](src/provider.ts) | The provider: query construction, response mapping, error translation |

### Search flow

`search()` snapshots the config, builds `GET {baseURL}/search?q=...&format=json` (plus the optional passthrough parameters), and reads the response byte-capped. Results without a URL are dropped, URLs dedupe, `content` maps to `snippet`, and `publishedDate` maps to `publishedAt`. The seam owns the final `maxResults` truncation.

</details>

-----

## Further Exploration

- [Web subsystem](../../../docs/subsystems/web.md) — the search/fetch requests and results, provider availability, and error codes.
- [Web package map](../README.md) — the package family and each role.
- [dsh-web](../web/README.md) — the web service this provider registers into.

## Known Limitations and Deferred Work

- The provider sends no authentication; a SearXNG instance exposed beyond loopback should be protected at the network layer.
- SearXNG answer boxes and infoboxes are not mapped; only the `results` list becomes sources.

<details>
<summary>Dev Note — click to expand</summary>

Added on branch `build/searxng-firecrawl-local` (upstream pin: see PIN.md at the repo root).

</details>
