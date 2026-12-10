/** Request and result shapes for the `browserHandoff` Remote namespace. @module */

/** Who may drive the agent's browser. */
export type HandoffDriver = 'agent' | 'human'

/** Set the driver of one live Session's agent browser. */
export interface BrowserHandoffSetDriverRequest {
  readonly sessionId: string
  readonly driver: HandoffDriver
  /** Free text the agent reads after a hand-back; ignored when taking over. Trimmed and capped at 2000 characters. */
  readonly note?: string
}

/** Current state of one live Session's agent browser. */
export interface BrowserHandoffState {
  readonly sessionId: string
  readonly driver: HandoffDriver
}

/** The Session is not live on this Host, so there is no agent browser to control. */
export interface BrowserHandoffSessionNotLive {
  readonly code: 'session-not-live'
  readonly sessionId: string
}

export type BrowserHandoffResult =
  | { readonly ok: true, readonly value: BrowserHandoffState }
  | { readonly ok: false, readonly error: BrowserHandoffSessionNotLive }
