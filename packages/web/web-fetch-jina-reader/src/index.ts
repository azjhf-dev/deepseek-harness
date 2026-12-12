/**
 * Self-hosted Jina Reader `WebFetchProvider` plugin. It contributes to the
 * `ctx.web` registry without owning the service. The deployment it talks to is
 * the OSS Reader image (`docker run -p 3000:8081 ghcr.io/jina-ai/reader:oss`).
 * @module @deepseek-ai/dsh-web-fetch-jina-reader
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-web'
import {
  JinaReaderFetchProvider,
  JINA_READER_DEFAULT_BASE_URL,
  JINA_READER_DEFAULT_USER_AGENT,
} from './provider.ts'
import type { JinaReaderFetchOptions } from './provider.ts'

const MAX_NODE_TIMER_DELAY_MS = 2_147_483_647

export {
  JinaReaderFetchProvider,
  JINA_READER_DEFAULT_BASE_URL,
  JINA_READER_DEFAULT_USER_AGENT,
  JINA_READER_PROVIDER_ID,
} from './provider.ts'
export type { JinaReaderFetchOptions } from './provider.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-fetch-jina-reader'

/** The web seam this provider registers into. */
export const inject = ['web']

/** Plugin config: the server endpoint and transport limits. */
export interface Config {
  /** Jina Reader base URL; the request URL is appended as the path. */
  baseURL?: string
  /** Fetch timeout in milliseconds, within Node's timer range. */
  timeoutMs?: number
  /** Maximum markdown body length in characters. */
  maxBodyChars?: number
  /** Maximum response body size in bytes. */
  maxResponseBytes?: number
  /** `User-Agent` header sent to the local Reader. */
  userAgent?: string
}

export const Config: z<Config> = z.object({
  baseURL: z.string().default(JINA_READER_DEFAULT_BASE_URL),
  timeoutMs: z.number().default(60_000),
  maxBodyChars: z.number().default(100_000),
  maxResponseBytes: z.number().default(5_000_000),
  userAgent: z.string().default(JINA_READER_DEFAULT_USER_AGENT),
})

/** Complete config after schemastery applies every field default. */
type ResolvedConfig = Required<Config>

/** A resource limit (byte/char/timeout cap) must be a positive finite number. */
function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`web-fetch-jina-reader: ${name} must be a positive finite number`)
  }
}

/** Register the self-hosted Jina Reader fetch provider with `ctx.web`. */
export function apply(ctx: Context, config: Config): void {
  // schemastery (Config) has already filled every defaulted field.
  const resolved = config as ResolvedConfig
  assertPositiveFinite('timeoutMs', resolved.timeoutMs)
  if (resolved.timeoutMs > MAX_NODE_TIMER_DELAY_MS) {
    throw new Error(`web-fetch-jina-reader: timeoutMs must be no greater than ${MAX_NODE_TIMER_DELAY_MS}`)
  }
  assertPositiveFinite('maxBodyChars', resolved.maxBodyChars)
  assertPositiveFinite('maxResponseBytes', resolved.maxResponseBytes)
  const options = (): JinaReaderFetchOptions => ({
    baseURL: resolved.baseURL,
    timeoutMs: resolved.timeoutMs,
    maxBodyChars: resolved.maxBodyChars,
    maxResponseBytes: resolved.maxResponseBytes,
    userAgent: resolved.userAgent,
  })
  ctx.web.registerFetchProvider(new JinaReaderFetchProvider(options))
}
