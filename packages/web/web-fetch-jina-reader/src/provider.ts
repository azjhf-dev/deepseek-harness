/**
 * Self-hosted Jina Reader fetch provider for `ctx.web`: reads a page through a
 * local Jina Reader deployment (`GET {baseURL}/{url}`), which renders
 * JavaScript pages in its bundled headless Chrome and answers markdown. This
 * is the baseline reader for the local web stack; pair it with the SearXNG
 * search provider, or A/B it against `dsh-web-fetch-firecrawl-local` by
 * switching the web seam's `fetchProvider`.
 * @module @deepseek-ai/dsh-web-fetch-jina-reader/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebFetchProvider,
  WebFetchRequest,
  WebFetchResult,
} from '@deepseek-ai/dsh-web'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'

/** Stable id this provider registers under. */
export const JINA_READER_PROVIDER_ID = 'jina-reader'

/**
 * Default server address: Reader's HTTP/1.1 port mapped to 3000
 * (`docker run -p 3000:8081 ghcr.io/jina-ai/reader:oss`).
 */
export const JINA_READER_DEFAULT_BASE_URL = 'http://127.0.0.1:3000'

/** Default `User-Agent`: an explicit product agent, never a browser disguise. */
export const JINA_READER_DEFAULT_USER_AGENT = 'deepseek-harness/0.0.1 (+https://github.com/deepseek-ai)'

/** Resolved provider options (the plugin's schemastery Config supplies defaults). */
export interface JinaReaderFetchOptions {
  /** Jina Reader base URL; the request URL is appended as the path. */
  baseURL: string
  /** Fetch timeout in milliseconds. */
  timeoutMs: number
  /** Maximum markdown body length in characters (truncated past this). */
  maxBodyChars: number
  /** Maximum response body size in bytes. */
  maxResponseBytes: number
  /** `User-Agent` header sent to the local Reader. */
  userAgent: string
}

/**
 * The self-hosted Jina Reader fetch provider. Reader answers non-2xx pages
 * with the upstream status and an explanatory text body, so a non-2xx scrape
 * is a result, matching the seam's rule that a fetched non-2xx response is
 * resource state, not an error.
 */
export class JinaReaderFetchProvider implements WebFetchProvider {
  readonly id = JINA_READER_PROVIDER_ID
  /** Picker description: what this provider suits and what it costs or cannot do. */
  readonly description: NonNullable<WebFetchProvider['description']> = {
    en: 'Self-hosted: reads pages through a local Jina Reader deployment, rendering JavaScript in its bundled Chrome. No API key. Heavier than a plain fetch; needs the Reader container running.',
  }

  /**
   * @param resolveOptions - the options for the NEXT operation, snapshotted
   * once at each operation's entry so one fetch never mixes two sections. A
   * thunk rather than a value because the plugin's settings section can change
   * between fetches.
   */
  constructor(private readonly resolveOptions: () => JinaReaderFetchOptions) {}

  /** No credentials to check — a usable base URL is enough. */
  available(): boolean {
    return parseBaseURL(this.resolveOptions().baseURL) !== undefined
  }

  async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
    const options = this.resolveOptions()
    const base = parseBaseURL(options.baseURL)
    if (base === undefined) {
      throw new WebError(`invalid Jina Reader baseURL "${options.baseURL}"`, 'WEB_INVALID_URL')
    }
    if (signal?.aborted) throw new WebError('web fetch aborted', 'WEB_ABORTED')

    // Reader takes the target URL as the path: GET http://host/https://example.com
    const endpoint = new URL(`${base.origin}${base.pathname.replace(/\/$/, '')}/${request.url}`)

    using d = deadline(signal, options.timeoutMs, 'WEB_FETCH_TIMEOUT')
    const { status, text } = await this.requestText(endpoint, d.signal, options)
    const truncated = text.length > options.maxBodyChars
    return {
      url: request.url,
      statusCode: status,
      body: { kind: 'text', content: truncated ? text.slice(0, options.maxBodyChars) : text },
      truncated,
    }
  }

  /** Send one GET and read the whole response body, byte-capped. */
  private async requestText(
    endpoint: URL,
    signal: AbortSignal,
    options: JinaReaderFetchOptions,
  ): Promise<{ status: number; text: string }> {
    let response: import('undici').Response
    try {
      const { fetch } = await import('undici')
      response = await fetch(endpoint, {
        method: 'GET',
        redirect: 'error',
        headers: {
          'user-agent': options.userAgent,
          'accept': 'text/plain, text/event-stream;q=0.9',
        },
        signal,
      })
    } catch (error: unknown) {
      throw translateAbortOrNetwork(error, signal, endpoint)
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
    return { status: response.status, text }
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
 * (`WEB_PROVIDER_ERROR`), which a stopped Reader produces as ECONNREFUSED.
 */
function translateAbortOrNetwork(error: unknown, signal: AbortSignal, endpoint: URL): WebError {
  const timeout = timeoutOf(signal, 'WEB_FETCH_TIMEOUT')
  if (timeout !== undefined) return new WebError('Jina Reader fetch timed out', 'WEB_FETCH_TIMEOUT', { cause: timeout })
  if (signal.aborted) return new WebError('web fetch aborted', 'WEB_ABORTED', { cause: error })
  return new WebError(`Jina Reader request to ${endpoint.origin} failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
}
