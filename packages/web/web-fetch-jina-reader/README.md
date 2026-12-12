---
description: "Self-hosted Jina Reader fetch backend for ctx.web: how deployments point web_fetch at a local Jina Reader."
kind: "package-reference"
---

# @deepseek-ai/dsh-web-fetch-jina-reader

English | [中文](README.zh.md)

## Summary

`dsh-web-fetch-jina-reader` lets models fetch pages through a self-hosted [Jina Reader](https://github.com/jina-ai/reader) deployment, which renders JavaScript in its bundled headless Chrome and answers clean markdown. Choose it when a deployment already runs the Reader container and wants `web_fetch` to use it; it is the baseline reader for the local web stack and the comparison point for `dsh-web-fetch-firecrawl-local`. It needs the Reader container running and is heavier than the anonymous HTTP fetcher.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

## Use this package

Load the package in a composition that already mounts the web service; it registers the `jina-reader` fetch provider, and `web_fetch` uses it once the web seam's `fetchProvider` selects it.

### When to choose it

Choose this package when `web_fetch` should read pages through an existing local Reader: the provider GETs `{baseURL}/{url}` and maps the markdown to a `text` body. Reader answers non-2xx pages with the upstream status and an explanatory body, and this provider keeps that status as resource state, matching the seam's rule that a fetched non-2xx response is a result, not an error.

### Minimal configuration

```yaml
- name: '@deepseek-ai/dsh-web'
- name: '@deepseek-ai/dsh-web-fetch-jina-reader'
- name: '@deepseek-ai/dsh-tool-web'
```

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `http://127.0.0.1:3000` | Jina Reader base URL; the request URL is appended as the path |
| `timeoutMs` | `60000` | Fetch timeout (ms); rendering is slower than a plain fetch |
| `maxBodyChars` | `100000` | Markdown body character cap |
| `maxResponseBytes` | `5000000` | Response body size cap |
| `userAgent` | `deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)` | `User-Agent` sent to the local Reader |

Pin the provider so it wins selection:

```yaml
- name: '@deepseek-ai/dsh-web'
  config:
    fetchProvider: jina-reader
```

### Server setup

```bash
docker run -d -p 3000:8081 ghcr.io/jina-ai/reader:oss
# then: curl http://localhost:3000/https://example.com
```

Map the HTTP/1.1 port (`8081`); the h2c port (`8080`) needs an HTTP/2 client.

### Failures and recovery

A stopped Reader or a transport failure fails the fetch as `WEB_PROVIDER_ERROR`. The tool stays registered either way, per the seam's stable-registration rule.

-----

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry: config schema, assertions, registration |
| [`src/provider.ts`](src/provider.ts) | The provider: request construction, response mapping, error translation |

### Fetch flow

`fetch()` snapshots the config, GETs `{baseURL}/{url}`, and reads the response byte-capped. The text body maps to a `text` result, truncated past `maxBodyChars`; the HTTP status passes through as `statusCode`.

</details>

-----

## Further Exploration

- [Web subsystem](../../../docs/subsystems/web.md) — the search/fetch requests and results, provider availability, and error codes.
- [Web package map](../README.md) — the package family and each role.
- [dsh-web](../web/README.md) — the web service this provider registers into.

## Known Limitations and Deferred Work

- Reader request headers (`x-responded-by`, proxy, cache controls) are not exposed; the provider sends a plain GET.
- Reader's streaming (SSE) mode is not used; the whole body is read before the result returns.

<details>
<summary>Dev Note — click to expand</summary>

Added on branch `build/searxng-firecrawl-local` (upstream pin: see PIN.md at the repo root).

</details>
