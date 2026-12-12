/**
 * Firecrawl Local fetch provider for `ctx.web`: scrapes through a
 * `firecrawl-local serve` process, which answers the Firecrawl v2 API on
 * loopback (`POST /v2/scrape`). Scraping, JavaScript rendering in the machine's
 * own Chrome, and markdown cleanup all run locally; no API key is needed for
 * the local routes. Run the server with `FIRECRAWL_CLOUD=off` so a page that
 * refuses the local machine fails instead of falling back to Firecrawl Cloud;
 * that server-side setting is the control. This provider additionally rejects
 * a cloud-served response unless `allowCloudFallback` is set — a detection
 * tripwire only, since the server has already sent the URL to Firecrawl
 * Cloud by the time the response arrives.
 * @module @deepseek-ai/dsh-web-fetch-firecrawl-local/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebFetchProvider,
  WebFetchRequest,
  WebFetchResult,
} from '@deepseek-ai/dsh-web'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'

/** Stable id this provider registers under. */
export const FIRECRAWL_LOCAL_PROVIDER_ID = 'firecrawl-local'

/** Default server address: `firecrawl-local serve` listens on 127.0.0.1:3002. */
export const FIRECRAWL_LOCAL_DEFAULT_BASE_URL = 'http://127.0.0.1:3002'

/** Default `User-Agent`: an explicit product agent, never a browser disguise. */
export const FIRECRAWL_LOCAL_DEFAULT_USER_AGENT = 'deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)'

/** Resolved provider options (the plugin's schemastery Config supplies defaults). */
export interface FirecrawlLocalFetchOptions {
  /** Firecrawl Local server base URL; `/v2/scrape` is appended. */
  baseURL: string
  /**
   * Scrape timeout in milliseconds. Rendering a JavaScript page in the local
   * browser is slower than a plain fetch, so this defaults higher than the
   * anonymous HTTP provider's.
   */
  timeoutMs: number
  /** Maximum markdown body length in characters (truncated past this). */
  maxBodyChars: number
  /** Maximum response body size in bytes. */
  maxResponseBytes: number
  /** `User-Agent` header sent to the local server (not to the scraped site). */
  userAgent: string
  /**
   * Accept a page Firecrawl Cloud fetched as the blocked-page fallback
   * (`"source": "firecrawl-cloud"` in the response metadata). Defaults to
   * false, so a cloud-served page fails loudly and the leak gets noticed.
   * This check cannot prevent the disclosure — the server already sent the
   * URL to Firecrawl Cloud before responding; `FIRECRAWL_CLOUD=off` on the
   * server is the control.
   */
  allowCloudFallback: boolean
}

/** The Firecrawl v2 scrape response shape (fields this provider reads). */
interface FirecrawlScrapeResponse {
  readonly success?: boolean
  readonly error?: string
  readonly data?: {
    readonly markdown?: string
    readonly html?: string
    readonly warning?: string
    readonly metadata?: {
      readonly statusCode?: number
      readonly url?: string
      readonly source?: string
      readonly blocked?: boolean
      readonly [key: string]: unknown
    }
  }
}

/**
 * Map a Firecrawl v2 scrape response to a normalized fetch result.
 *
 * @param response - the parsed scrape response body.
 * @param requestUrl - the URL the scrape was asked for (fallback when the
 *   response carries no final URL).
 * @param maxBodyChars - character cap applied to the markdown body.
 * @param allowCloudFallback - whether a cloud-served page is accepted.
 * @returns the normalized result with the markdown body as `text`.
 * @throws {@link WebError} on a failed, blocked, or cloud-served scrape.
 */
export function mapScrapeResponse(
  response: FirecrawlScrapeResponse,
  requestUrl: string,
  maxBodyChars: number,
  allowCloudFallback: boolean,
): WebFetchResult {
  const metadata = response.data?.metadata
  if (response.success !== true || response.data === undefined) {
    throw new WebError(
      `Firecrawl Local scrape failed${response.error !== undefined ? `: ${response.error}` : ''}`,
      'WEB_PROVIDER_ERROR',
    )
  }
  if (metadata?.blocked === true) {
    throw new WebError(
      `the site refused this machine${response.data.warning !== undefined ? `: ${response.data.warning}` : ''}`,
      'WEB_FETCH_BLOCKED',
    )
  }
  if (metadata?.source === 'firecrawl-cloud' && !allowCloudFallback) {
    throw new WebError(
      'the page was fetched by Firecrawl Cloud, not locally; run firecrawl-local with FIRECRAWL_CLOUD=off, or set allowCloudFallback to accept cloud-fetched pages',
      'WEB_CLOUD_FALLBACK',
    )
  }
  const markdown = response.data.markdown
  if (typeof markdown !== 'string') {
    throw new WebError(
      `Firecrawl Local returned no markdown${response.data.warning !== undefined ? `: ${response.data.warning}` : ''}`,
      'WEB_PROVIDER_ERROR',
    )
  }
  const truncated = markdown.length > maxBodyChars
  return {
    url: typeof metadata?.url === 'string' && metadata.url.length > 0 ? metadata.url : requestUrl,
    statusCode: typeof metadata?.statusCode === 'number' ? metadata.statusCode : 200,
    body: { kind: 'text', content: truncated ? markdown.slice(0, maxBodyChars) : markdown },
    truncated,
  }
}

/**
 * The Firecrawl Local fetch provider. No credential, so `available()` checks
 * configuration only; a stopped server surfaces as `WEB_PROVIDER_ERROR` at
 * fetch time, not as a hidden tool.
 */
export class FirecrawlLocalFetchProvider implements WebFetchProvider {
  readonly id = FIRECRAWL_LOCAL_PROVIDER_ID
  /** Picker description: what this provider suits and what it costs or cannot do. */
  readonly description: NonNullable<WebFetchProvider['description']> = {
    en: 'Self-hosted: scrapes through firecrawl-local on this machine, rendering JavaScript pages in local Chrome. No API key. Needs a running firecrawl-local serve; heavier than a plain fetch.',
  }

  /**
   * @param resolveOptions - the options for the NEXT operation, snapshotted
   * once at each operation's entry so one fetch never mixes two sections. A
   * thunk rather than a value because the plugin's settings section can change
   * between fetches.
   */
  constructor(private readonly resolveOptions: () => FirecrawlLocalFetchOptions) {}

  /** No credentials to check — a usable base URL is enough. */
  available(): boolean {
    return parseBaseURL(this.resolveOptions().baseURL) !== undefined
  }

  async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
    const options = this.resolveOptions()
    const base = parseBaseURL(options.baseURL)
    if (base === undefined) {
      throw new WebError(`invalid Firecrawl Local baseURL "${options.baseURL}"`, 'WEB_INVALID_URL')
    }
    if (signal?.aborted) throw new WebError('web fetch aborted', 'WEB_ABORTED')

    const endpoint = new URL('/v2/scrape', base)
    using d = deadline(signal, options.timeoutMs, 'WEB_FETCH_TIMEOUT')
    const text = await this.requestText(endpoint, request.url, d.signal, options)
    let parsed: FirecrawlScrapeResponse
    try {
      parsed = JSON.parse(text) as FirecrawlScrapeResponse
    } catch (error: unknown) {
      throw new WebError(
        `Firecrawl Local at ${endpoint.origin} returned a non-JSON response; is firecrawl-local serve running there?`,
        'WEB_PROVIDER_ERROR',
        { cause: error },
      )
    }
    return mapScrapeResponse(parsed, request.url, options.maxBodyChars, options.allowCloudFallback)
  }

  /** POST one scrape request and read the whole response body, byte-capped. */
  private async requestText(
    endpoint: URL,
    url: string,
    signal: AbortSignal,
    options: FirecrawlLocalFetchOptions,
  ): Promise<string> {
    let response: import('undici').Response
    try {
      const { fetch } = await import('undici')
      response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'user-agent': options.userAgent,
          'content-type': 'application/json',
          'accept': 'application/json',
        },
        body: JSON.stringify({ url, formats: ['markdown'] }),
        signal,
      })
    } catch (error: unknown) {
      throw translateAbortOrNetwork(error, signal, endpoint)
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new WebError(
        `Firecrawl Local scrape failed (HTTP ${response.status}) at ${endpoint.origin}`,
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
          'WEB_FETCH_TOO_LARGE',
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
        'WEB_FETCH_TOO_LARGE',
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
 * deadline signal: our own timeout is `WEB_FETCH_TIMEOUT`, any other abort is
 * `WEB_ABORTED`, and a throw with the signal not aborted is a transport failure
 * (`WEB_PROVIDER_ERROR`), which a stopped firecrawl-local produces as ECONNREFUSED.
 */
function translateAbortOrNetwork(error: unknown, signal: AbortSignal, endpoint: URL): WebError {
  const timeout = timeoutOf(signal, 'WEB_FETCH_TIMEOUT')
  if (timeout !== undefined) return new WebError('Firecrawl Local fetch timed out', 'WEB_FETCH_TIMEOUT', { cause: timeout })
  if (signal.aborted) return new WebError('web fetch aborted', 'WEB_ABORTED', { cause: error })
  return new WebError(
    `Firecrawl Local request to ${endpoint.origin} failed: ${String(error)}`,
    'WEB_PROVIDER_ERROR',
    { cause: error },
  )
}
