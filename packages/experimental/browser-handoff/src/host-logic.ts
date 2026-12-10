/** Cordis-free core of the Host guard: one registry per Session, tool admission, turn start and hand-back note. @module */

import { ControlRegistry, type ControlOptions } from './control.ts'
import { renderPackets } from './annotation.ts'
import { guardBrowserTool } from './guard.ts'

/** The one tab the agent's own browser exposes. The agent browser is a single shared context. */
export const AGENT_TAB = 'agent-browser'

/** Verdict for one tool call: run it, or refuse with text the model reads as the tool error. */
export type CallVerdict = { allow: true } | { allow: false, reason: string }

/** Holds a {@link ControlRegistry} per Session key (any object, so Sessions can be garbage collected). */
export class HostGuard {
  readonly #registries = new WeakMap<object, ControlRegistry>()
  readonly #options: ControlOptions

  constructor(options: ControlOptions = {}) { this.#options = options }

  /** The registry for a Session, created on first use with the agent tab open. */
  registry(session: object): ControlRegistry {
    let registry = this.#registries.get(session)
    if (registry === undefined) {
      registry = new ControlRegistry(this.#options)
      registry.open(AGENT_TAB)
      this.#registries.set(session, registry)
    }
    return registry
  }

  /** Decide a tool call. Names outside the Playwright MCP prefix always pass. */
  admit(session: object | undefined, toolName: string, args: unknown): CallVerdict {
    if (session === undefined) return { allow: true }
    const record = typeof args === 'object' && args !== null && !Array.isArray(args) ? args as Record<string, unknown> : {}
    const verdict = guardBrowserTool(this.registry(session), AGENT_TAB, toolName, record)
    return verdict.ok ? { allow: true } : { allow: false, reason: verdict.message }
  }

  /** Call when a step starts. A user message in it starts a new turn, which frees a tab handed back earlier. */
  onStep(session: object, hasUserMessage: boolean): void {
    if (hasUserMessage) this.registry(session).beginTurn()
  }

  /** The queued hand-back note rendered for the prompt, once. Undefined when there is none. */
  takeHandBackText(session: object): string | undefined {
    const note = this.registry(session).consumeNote()
    return note === undefined ? undefined : renderPackets([], note)
  }
}
