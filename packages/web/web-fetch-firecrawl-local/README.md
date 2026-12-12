---
description: "Firecrawl Local fetch backend for ctx.web: how deployments point web_fetch at a firecrawl-local serve process."
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-firecrawl-local

English | [中文](README.zh.md)

## Summary

`dsh-web-fetch-firecrawl-local` lets models fetch pages through [Firecrawl Local](https://docs.firecrawl.dev/quickstarts/firecrawl-local), a single binary that scrapes, renders JavaScript in the machine's own Chrome, and cleans pages into markdown on the host it runs on. Choose it when a deployment wants a self-hosted reader that handles JavaScript-heavy pages without a Firecrawl account; it needs a running `firecrawl-local serve` and is heavier than the anonymous HTTP fetcher. Run the server with `FIRECRAWL_CLOUD=off` for fully local operation — that server-side setting is the control that keeps URLs on the machine; this provider only detects and rejects a cloud-served response after the fact.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

## Use this package

Load the package in a composition that already mounts the web service; it registers the `firecrawl-local` fetch provider, and `web_fetch` uses it once the web seam's `fetchProvider` selects it.

### When to choose it

Choose this package when `web_fetch` should read pages that need JavaScript, without sending the URL to a hosted reader: `firecrawl-local serve` answers the Firecrawl v2 API on loopback, and this provider posts one scrape per fetch. The markdown comes back as a `text` body; `dsh-tool-web` presents it under its untrusted-content notice.

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-fetch-firecrawl-local'
- name: '@deepseek-ai/dsh-tool-web'
```

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `http://127.0.0.1:3002` | Firecrawl Local server base URL; `/v2/scrape` is appended |
| `timeoutMs` | `60000` | Scrape timeout (ms); rendering is slower than a plain fetch |
| `maxBodyChars` | `100000` | Markdown body character cap |
| `maxResponseBytes` | `5000000` | Response body size cap |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | `User-Agent` sent to the local server |
| `allowCloudFallback` | `false` | Accept pages Firecrawl Cloud fetched as the blocked-page fallback |

Pin the provider so it wins selection:

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    fetchProvider: firecrawl-local
```

### Server setup

```bash
cargo install firecrawl-local --version 0.1.1   # pinned; see PIN.md
FIRECRAWL_CLOUD=off firecrawl-local serve        # http://127.0.0.1:3002
```

Chrome or Chromium on the same machine unlocks JavaScript rendering; without it static pages still work. `serve` binds `127.0.0.1` and refuses private-address targets unless started with `--allow-private`.

### The cloud-fallback contract

Firecrawl Local forwards three things to Firecrawl Cloud: search, Alexandria data providers, and pages that refuse both its plain fetch and its local browser. A cloud-fetched page carries `"source": "firecrawl-cloud"` in its response metadata. `FIRECRAWL_CLOUD=off` on the server is the control: with it, the server never makes that hand-off. This provider also checks the response metadata and fails a cloud-served page as `WEB_CLOUD_FALLBACK` unless `allowCloudFallback` is set — a detection tripwire, not containment, because by the time the response arrives the server has already sent the URL to Firecrawl Cloud. If the tripwire fires, the fix is the server's environment, not the rejected response.

### Failures and recovery

A stopped server, a non-2xx answer, or a failed scrape fails the fetch as `WEB_PROVIDER_ERROR`; a page the site refused fails as `WEB_FETCH_BLOCKED`. The tool stays registered either way, per the seam's stable-registration rule.

-----

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: config schema, assertions, registration |
| [`src/provider.ts`](src/provider.ts) | The provider: scrape request, response mapping, error translation |

### Fetch flow

`fetch()` snapshots the config, posts `{url, formats: ["markdown"]}` to `{baseURL}/v2/scrape`, and reads the response byte-capped. A successful scrape maps `data.markdown` to a `text` body and `data.metadata.statusCode` / `data.metadata.url` to the result; the body is truncated past `maxBodyChars`.

</details>

-----

## Further Exploration

- [Web subsystem](../../../docs/subsystems/web.md) — the search/fetch requests and results, provider availability, and error codes.
- [Web package map](../README.md) — the package family and each role.
- [dsh-web](../web/README.md) — the web service this provider registers into.
- [Firecrawl Local documentation](https://docs.firecrawl.dev/quickstarts/firecrawl-local) — install, commands, and the `FIRECRAWL_CLOUD` switch.

## Known Limitations and Deferred Work

- Only the `markdown` format is requested; links, HTML, and screenshots are not mapped.
- Crawl, map, and batch routes of the v2 API are not used; one `web_fetch` is one scrape.
- Local scrapes skip Firecrawl's `json` and `summary` formats and ignore browser `actions` (a Firecrawl Local limitation).

<details>
<summary>Dev Note — click to expand</summary>

Added on branch `build/searxng-firecrawl-local` (upstream pin: see PIN.md at the repo root).

</details>
