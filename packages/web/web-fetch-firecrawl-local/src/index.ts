/**
 * Firecrawl Local `WebFetchProvider` plugin. It contributes to the `ctx.web`
 * registry without owning the service. The server it talks to is one binary
 * (`cargo install firecrawl-local`, then `firecrawl-local serve`); run it with
 * `FIRECRAWL_CLOUD=off` for fully local operation.
 * @module @deepseek-ai/dsh-web-fetch-firecrawl-local
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-web'
import {
  FirecrawlLocalFetchProvider,
  FIRECRAWL_LOCAL_DEFAULT_BASE_URL,
  FIRECRAWL_LOCAL_DEFAULT_USER_AGENT,
} from './provider.ts'
import type { FirecrawlLocalFetchOptions } from './provider.ts'

const MAX_NODE_TIMER_DELAY_MS = 2_147_483_647

export {
  FirecrawlLocalFetchProvider,
  FIRECRAWL_LOCAL_DEFAULT_BASE_URL,
  FIRECRAWL_LOCAL_DEFAULT_USER_AGENT,
  FIRECRAWL_LOCAL_PROVIDER_ID,
  mapScrapeResponse,
} from './provider.ts'
export type { FirecrawlLocalFetchOptions } from './provider.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-fetch-firecrawl-local'

/** The web seam this provider registers into. */
export const inject = ['web']

/** Plugin config: the server endpoint, the cloud-fallback policy, and transport limits. */
export interface Config {
  /** Firecrawl Local server base URL; `/v2/scrape` is appended. */
  baseURL?: string
  /** Scrape timeout in milliseconds, within Node's timer range. */
  timeoutMs?: number
  /** Maximum markdown body length in characters. */
  maxBodyChars?: number
  /** Maximum response body size in bytes. */
  maxResponseBytes?: number
  /** `User-Agent` header sent to the local server. */
  userAgent?: string
  /** Accept pages Firecrawl Cloud fetched as the blocked-page fallback. Defaults to false. */
  allowCloudFallback?: boolean
}

export const Config: z<Config> = z.object({
  baseURL: z.string().default(FIRECRAWL_LOCAL_DEFAULT_BASE_URL),
  timeoutMs: z.number().default(60_000),
  maxBodyChars: z.number().default(100_000),
  maxResponseBytes: z.number().default(5_000_000),
  userAgent: z.string().default(FIRECRAWL_LOCAL_DEFAULT_USER_AGENT),
  allowCloudFallback: z.boolean().default(false),
})

/** Complete config after schemastery applies every field default. */
type ResolvedConfig = Required<Config>

/** A resource limit (byte/char/timeout cap) must be a positive finite number. */
function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`web-fetch-firecrawl-local: ${name} must be a positive finite number`)
  }
}

/** Register the Firecrawl Local fetch provider with `ctx.web`. */
export function apply(ctx: Context, config: Config): void {
  // schemastery (Config) has already filled every defaulted field.
  const resolved = config as ResolvedConfig
  assertPositiveFinite('timeoutMs', resolved.timeoutMs)
  if (resolved.timeoutMs > MAX_NODE_TIMER_DELAY_MS) {
    throw new Error(`web-fetch-firecrawl-local: timeoutMs must be no greater than ${MAX_NODE_TIMER_DELAY_MS}`)
  }
  assertPositiveFinite('maxBodyChars', resolved.maxBodyChars)
  assertPositiveFinite('maxResponseBytes', resolved.maxResponseBytes)
  const options = (): FirecrawlLocalFetchOptions => ({
    baseURL: resolved.baseURL,
    timeoutMs: resolved.timeoutMs,
    maxBodyChars: resolved.maxBodyChars,
    maxResponseBytes: resolved.maxResponseBytes,
    userAgent: resolved.userAgent,
    allowCloudFallback: resolved.allowCloudFallback,
  })
  ctx.web.registerFetchProvider(new FirecrawlLocalFetchProvider(options))
}
