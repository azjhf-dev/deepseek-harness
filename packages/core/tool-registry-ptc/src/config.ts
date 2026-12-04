/** Configuration shared by plugin mounting and direct registry construction. @module */
import z from '@deepseek-ai/schemastery'

/** Program execution limits. */
export interface Config {
  /** Nested tool-call attempts per minute of resolved runtime timeout, including failed calls. */
  maxSubCallsPerMinute: number
  /** Maximum overlapping concurrency-safe program subcalls. */
  maxParallelSubCalls: number
  /**
   * Estimated tokens (characters / 4) the SDK may spend on full tool declarations. `0` declares every tool.
   * Tools beyond the budget are listed by name only and found with `toolbox.searchTools({ query })` / `toolbox.describeTool({ name })`.
   */
  sdkInlineBudgetTokens: number
}

/** Validated timeout-based call allowance and concurrency; parallelism of one makes subcalls serial. */
export const Config: z<Partial<Config>, Config> = z.object({
  maxSubCallsPerMinute: z.natural().min(1).default(1024),
  maxParallelSubCalls: z.natural().min(1).default(10),
  sdkInlineBudgetTokens: z.natural().default(0),
})
