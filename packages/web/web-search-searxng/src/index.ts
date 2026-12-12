/**
 * SearXNG `WebSearchProvider` plugin. It contributes to the `ctx.web` registry
 * without owning the service. Pair it with a local fetch provider
 * (`dsh-web-fetch-firecrawl-local` or `dsh-web-fetch-jina-reader`) for a fully
 * self-hosted web stack.
 * @module @deepseek-ai/dsh-web-search-searxng
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-web'
import {
  SearxngSearchProvider,
  SEARXNG_DEFAULT_BASE_URL,
  SEARXNG_DEFAULT_USER_AGENT,
} from './provider.ts'
import type { SearxngSearchOptions } from './provider.ts'

const MAX_NODE_TIMER_DELAY_MS = 2_147_483_647

export {
  SearxngSearchProvider,
  SEARXNG_DEFAULT_BASE_URL,
  SEARXNG_DEFAULT_USER_AGENT,
  SEARXNG_PROVIDER_ID,
  mapSearxngResponse,
} from './provider.ts'
export type { SearxngSearchOptions } from './provider.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-search-searxng'

/** The web seam this provider registers into. */
export const inject = ['web']

/** Plugin config: the instance endpoint, passthrough query controls, and transport limits. */
export interface Config {
  /** SearXNG instance base URL; `/search` is appended. */
  baseURL?: string
  /** Request timeout in milliseconds, within Node's timer range. */
  timeoutMs?: number
  /** Maximum response body size in bytes. */
  maxResponseBytes?: number
  /** `User-Agent` header sent on every request. */
  userAgent?: string
  /** Optional SearXNG `categories` parameter (comma-separated), forwarded unchanged. */
  categories?: string
  /** Optional SearXNG `engines` parameter (comma-separated), forwarded unchanged. */
  engines?: string
  /** Optional SearXNG `language` parameter (e.g. `en`, `zh-CN`), forwarded unchanged. */
  language?: string
}

export const Config: z<Config> = z.object({
  baseURL: z.string().default(SEARXNG_DEFAULT_BASE_URL),
  timeoutMs: z.number().default(30_000),
  maxResponseBytes: z.number().default(1_000_000),
  userAgent: z.string().default(SEARXNG_DEFAULT_USER_AGENT),
  categories: z.string(),
  engines: z.string(),
  language: z.string(),
})

/** Complete config after schemastery applies every field default. */
type ResolvedConfig = Required<Omit<Config, 'categories' | 'engines' | 'language'>> & Config

/** A resource limit (byte/timeout cap) must be a positive finite number. */
function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`web-search-searxng: ${name} must be a positive finite number`)
  }
}

/** Register the SearXNG search provider with `ctx.web`. */
export function apply(ctx: Context, config: Config): void {
  // schemastery (Config) has already filled every defaulted field.
  const resolved = config as ResolvedConfig
  assertPositiveFinite('timeoutMs', resolved.timeoutMs)
  if (resolved.timeoutMs > MAX_NODE_TIMER_DELAY_MS) {
    throw new Error(`web-search-searxng: timeoutMs must be no greater than ${MAX_NODE_TIMER_DELAY_MS}`)
  }
  assertPositiveFinite('maxResponseBytes', resolved.maxResponseBytes)
  const options = (): SearxngSearchOptions => ({
    baseURL: resolved.baseURL ?? SEARXNG_DEFAULT_BASE_URL,
    timeoutMs: resolved.timeoutMs,
    maxResponseBytes: resolved.maxResponseBytes,
    userAgent: resolved.userAgent,
    ...resolved.categories !== undefined ? { categories: resolved.categories } : {},
    ...resolved.engines !== undefined ? { engines: resolved.engines } : {},
    ...resolved.language !== undefined ? { language: resolved.language } : {},
  })
  ctx.web.registerSearchProvider(new SearxngSearchProvider(options))
}
