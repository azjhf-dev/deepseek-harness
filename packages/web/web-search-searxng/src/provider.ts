/**
 * SearXNG search provider for `ctx.web`: queries a SearXNG instance's JSON API
 * (`GET /search?q=...&format=json`) and maps its result list onto the seam's
 * normalized sources. SearXNG is a metasearch engine, so no credential is
 * required; the instance itself forwards queries to its configured upstream
 * engines, which have their own terms and rate limits.
 * @module @deepseek-ai/dsh-web-search-searxng/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebSearchProvider,
  WebSearchRequest,
  WebSearchResult,
  WebSearchSource,
} from '@deepseek-ai/dsh-web'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'

/** Stable id this provider registers under. */
export const SEARXNG_PROVIDER_ID = 'searxng'

/**
 * Default instance address: the loopback SearXNG port the sanitized
 * sharp-search container exposes (`searxng/settings.yml` there enables the
 * JSON format this provider needs).
 */
export const SEARXNG_DEFAULT_BASE_URL = 'http://127.0.0.1:8888'

/** Default `User-Agent`: an explicit product agent, never a browser disguise. */
export const SEARXNG_DEFAULT_USER_AGENT = 'deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)'

/** Resolved provider options (the plugin's schemastery Config supplies defaults). */
export interface SearxngSearchOptions {
  /** SearXNG instance base URL; `/search` is appended. */
  baseURL: string
  /** Request timeout in milliseconds. */
  timeoutMs: number
  /** Maximum response body size in bytes. */
  maxResponseBytes: number
  /** `User-Agent` header sent on every request. */
  userAgent: string
  /** Optional SearXNG `categories` parameter (comma-separated), forwarded unchanged. */
  categories?: string
  /** Optional SearXNG `engines` parameter (comma-separated), forwarded unchanged. */
  engines?: string
  /** Optional SearXNG `language` parameter (e.g. `en`, `zh-CN`), forwarded unchanged. */
  language?: string
}

/** One entry of the SearXNG JSON API's `results` array (fields this provider reads). */
interface SearxngResultEntry {
  readonly url?: string
  readonly title?: string
  readonly content?: string
  readonly publishedDate?: string
}

/** The SearXNG JSON API response shape (fields this provider reads). */
interface SearxngSearchResponse {
  readonly results?: readonly SearxngResultEntry[]
}

/**
 * Map a SearXNG JSON response to a normalized search result. Entries without a
 * URL are dropped and URLs dedupe (two upstream engines can surface the same
 * page); `content` becomes `snippet` and `publishedDate` becomes `publishedAt`.
 * The web service owns the final `maxResults` truncation, so `truncated` is
 * always `false` here.
 *
 * @param response - the parsed SearXNG response body.
 * @returns the normalized result with deduped sources.
 */
export function mapSearxngResponse(response: SearxngSearchResponse): WebSearchResult {
  const seen = new Set<string>()
  const sources: WebSearchSource[] = []
  for (const item of response.results ?? []) {
    if (typeof item.url !== 'string' || item.url.length === 0 || seen.has(item.url)) continue
    seen.add(item.url)
    sources.push({
      url: item.url,
      ...typeof item.title === 'string' && item.title.length > 0 ? { title: item.title } : {},
      ...typeof item.content === 'string' && item.content.length > 0 ? { snippet: item.content } : {},
      ...typeof item.publishedDate === 'string' && item.publishedDate.length > 0
        ? { publishedAt: item.publishedDate }
        : {},
    })
  }
  return { sources, truncated: false }
}

/**
 * The SearXNG-backed search provider. No credential, so `available()` checks
 * configuration only; a stopped instance surfaces as `WEB_PROVIDER_ERROR` at
 * search time, not as a hidden tool.
 */
export class SearxngSearchProvider implements WebSearchProvider {
  readonly id = SEARXNG_PROVIDER_ID
  /** Picker description: what this provider suits and what it costs or cannot do. */
  readonly description: NonNullable<WebSearchProvider['description']> = {
    en: 'Free and self-hosted: queries your own SearXNG instance, which forwards to its configured upstream engines. No API key, but upstream engine rate limits apply.',
  }

  /**
   * @param resolveOptions - the options for the NEXT operation, snapshotted
   * once at each operation's entry so one search never mixes two sections. A
   * thunk rather than a value because the plugin's settings section can change
   * between searches.
   */
  constructor(private readonly resolveOptions: () => SearxngSearchOptions) {}

  /** No credentials to check — a usable base URL is enough. */
  available(): boolean {
    return parseBaseURL(this.resolveOptions().baseURL) !== undefined
  }

  async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
    const options = this.resolveOptions()
    const base = parseBaseURL(options.baseURL)
    if (base === undefined) {
      throw new WebError(`invalid SearXNG baseURL "${options.baseURL}"`, 'WEB_INVALID_URL')
    }
    if (signal?.aborted) throw new WebError('web search aborted', 'WEB_ABORTED')

    const endpoint = new URL('/search', base)
    endpoint.searchParams.set('q', request.query)
    endpoint.searchParams.set('format', 'json')
    if (options.categories !== undefined && options.categories.length > 0) {
      endpoint.searchParams.set('categories', options.categories)
    }
    if (options.engines !== undefined && options.engines.length > 0) {
      endpoint.searchParams.set('engines', options.engines)
    }
    if (options.language !== undefined && options.language.length > 0) {
      endpoint.searchParams.set('language', options.language)
    }

    // One signal stops both the request and the body read; the deadline's
    // TimeoutReason later distinguishes this provider's timeout from caller
    // or outer-deadline cancellation.
    using d = deadline(signal, options.timeoutMs, 'WEB_SEARCH_TIMEOUT')
    const text = await this.requestText(endpoint, d.signal, options)
    let parsed: SearxngSearchResponse
    try {
      parsed = JSON.parse(text) as SearxngSearchResponse
    } catch (error: unknown) {
      // SearXNG answers HTML, not JSON, when its `json` search format is not
      // enabled in settings.yml — the most common misconfiguration.
      throw new WebError(
        'SearXNG returned a non-JSON response; enable the `json` search format in its settings.yml',
        'WEB_PROVIDER_ERROR',
        { cause: error },
      )
    }
    return mapSearxngResponse(parsed)
  }

  /** Send one GET and read the whole response body, byte-capped. */
  private async requestText(endpoint: URL, signal: AbortSignal, options: SearxngSearchOptions): Promise<string> {
    let response: import('undici').Response
    try {
      const { fetch } = await import('undici')
      response = await fetch(endpoint, {
        method: 'GET',
        redirect: 'error',
        headers: {
          'user-agent': options.userAgent,
          'accept': 'application/json',
        },
        signal,
      })
    } catch (error: unknown) {
      throw translateAbortOrNetwork(error, signal, endpoint)
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new WebError(
        `SearXNG search failed (HTTP ${response.status}) at ${endpoint.origin}`,
        'WEB_PROVIDER_ERROR',
      )
    }
    const declared = response.headers.get('content-length')
    if (declared !== null) {
      const length = Number(declared)
      if (Number.isFinite(length) && length > options.maxResponseBytes) {
        await response.body?.cancel()
        throw new WebError(
          `response exceeds the maximum of ${options.maxResponseBytes} bytes`,
          'WEB_SEARCH_TOO_LARGE',
        )
      }
    }
    let text: string
    try {
      text = await response.text()
    } catch (error: unknown) {
      throw translateAbortOrNetwork(error, signal, endpoint)
    }
    if (text.length > options.maxResponseBytes) {
      throw new WebError(
        `response exceeds the maximum of ${options.maxResponseBytes} bytes`,
        'WEB_SEARCH_TOO_LARGE',
      )
    }
    return text
  }
}

/** Parse a base URL, requiring http(s); `undefined` when unusable. */
function parseBaseURL(baseURL: string): URL | undefined {
  try {
    const url = new URL(baseURL)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined
  } catch {
    return undefined
  }
}

/**
 * Translate a thrown fetch/read error into a `WebError`, classified by the
 * deadline signal: our own timeout is `WEB_SEARCH_TIMEOUT`, any other abort is
 * `WEB_ABORTED`, and a throw with the signal not aborted is a transport failure
 * (`WEB_PROVIDER_ERROR`), which a stopped SearXNG instance produces as ECONNREFUSED.
 */
function translateAbortOrNetwork(error: unknown, signal: AbortSignal, endpoint: URL): WebError {
  const timeout = timeoutOf(signal, 'WEB_SEARCH_TIMEOUT')
  if (timeout !== undefined) return new WebError('SearXNG search timed out', 'WEB_SEARCH_TIMEOUT', { cause: timeout })
  if (signal.aborted) return new WebError('web search aborted', 'WEB_ABORTED', { cause: error })
  return new WebError(`SearXNG search request to ${endpoint.origin} failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
}
