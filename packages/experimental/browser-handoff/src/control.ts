/** Who may drive a shared browser tab: the agent, or the human who took over. @module */

/** Current driver of one tab. */
export type Driver = 'agent' | 'human'

/** Why a tab call was refused. */
export type RefusalReason = 'human-has-control' | 'subagents-disabled' | 'tab-not-found' | 'blocked-origin'

/** Result of asking whether an agent may act on a tab now. */
export type Admission = { ok: true } | { ok: false, reason: RefusalReason, message: string }

/** What the human tells the agent when handing the tab back. */
export interface HandBackNote {
  /** Free text: what the human tried and what to check next. */
  note: string
  /** Milliseconds the human held control. */
  heldMs: number
}

/** Per-tab record exposed to the UI. */
export interface TabControl {
  tabId: string
  driver: Driver
  /** Epoch ms when the human took over; absent while the agent drives. */
  humanSince?: number
  /** Turn in which the human took over; the agent stays out until a later turn begins. */
  takenInTurn?: number
}

/** Options for the control registry. */
export interface ControlOptions {
  /** Clock, injectable for tests. */
  now?: () => number
  /** Kimi parity: subagents may drive a tab only when this is true. Defaults to false. */
  allowSubagents?: boolean
  /** Approved origins for agent navigation; empty or absent means any HTTP(S) origin. */
  allowOrigins?: readonly string[]
}

/** Origins the agent may never actuate, matching Antigravity's identity and payment blocks. */
export const ALWAYS_BLOCKED_HOSTS: readonly string[] = [
  'accounts.google.com', 'myaccount.google.com', 'login.microsoftonline.com', 'login.live.com',
  'appleid.apple.com', 'idmsa.apple.com', '*.okta.com', '*.auth0.com',
  'checkout.stripe.com', 'js.stripe.com', '*.paypal.com', '*.adyen.com', '*.braintreegateway.com', 'pay.google.com',
]

/** Whether a host matches an exact or `*.suffix` pattern. */
export function hostMatches(host: string, pattern: string): boolean {
  const h = host.toLowerCase()
  const p = pattern.toLowerCase()
  return p.startsWith('*.') ? h === p.slice(2) || h.endsWith(p.slice(1)) : h === p
}

/**
 * Tracks the driver of each tab and the turn boundary rule.
 * Take over stops the agent for the current turn. The agent resumes only after the human hands back
 * and a new turn starts, so a half-finished agent step cannot fight the human.
 */
export class ControlRegistry {
  readonly #tabs = new Map<string, TabControl>()
  readonly #now: () => number
  readonly #allowSubagents: boolean
  readonly #allowOrigins: readonly string[]
  #turn = 0
  #pendingNote: HandBackNote | undefined

  constructor(options: ControlOptions = {}) {
    this.#now = options.now ?? Date.now
    this.#allowSubagents = options.allowSubagents ?? false
    this.#allowOrigins = options.allowOrigins ?? []
  }

  /** Register a tab under agent control. Idempotent. */
  open(tabId: string): TabControl {
    const existing = this.#tabs.get(tabId)
    if (existing !== undefined) return { ...existing }
    const tab: TabControl = { tabId, driver: 'agent' }
    this.#tabs.set(tabId, tab)
    return { ...tab }
  }

  /** Forget a closed tab. */
  close(tabId: string): void { this.#tabs.delete(tabId) }

  /** Snapshot for the UI, including a live held-time. */
  get(tabId: string): (TabControl & { heldMs: number }) | undefined {
    const tab = this.#tabs.get(tabId)
    if (tab === undefined) return undefined
    return { ...tab, heldMs: tab.humanSince === undefined ? 0 : this.#now() - tab.humanSince }
  }

  /** Start of a new agent turn. Tabs the human handed back become available again. */
  beginTurn(): number { return ++this.#turn }

  /** Human clicks Take over. Returns false for an unknown tab. */
  takeOver(tabId: string): boolean {
    const tab = this.#tabs.get(tabId)
    if (tab === undefined) return false
    if (tab.driver === 'human') return true
    tab.driver = 'human'
    tab.humanSince = this.#now()
    tab.takenInTurn = this.#turn
    return true
  }

  /**
   * Human gives the tab back. The note is queued for the next turn's composer text.
   * The agent is still refused during the current turn.
   */
  handBack(tabId: string, note = ''): HandBackNote | undefined {
    const tab = this.#tabs.get(tabId)
    if (tab === undefined || tab.driver !== 'human') return undefined
    const heldMs = tab.humanSince === undefined ? 0 : this.#now() - tab.humanSince
    const handBack = { note: note.trim().slice(0, 2000), heldMs }
    this.#pendingNote = handBack
    tab.driver = 'agent'
    delete tab.humanSince
    return handBack
  }

  /** Take the queued hand-back note, once, for the next prompt. */
  consumeNote(): HandBackNote | undefined {
    const note = this.#pendingNote
    this.#pendingNote = undefined
    return note
  }

  /**
   * Decide whether an agent action on a tab may run now.
   * @param tabId - target tab.
   * @param actor - the main agent or a delegated subagent.
   * @param url - page URL the action would load or act on, when known.
   */
  admit(tabId: string, actor: 'agent' | 'subagent' = 'agent', url?: string): Admission {
    const tab = this.#tabs.get(tabId)
    if (tab === undefined) return { ok: false, reason: 'tab-not-found', message: `No browser tab ${tabId}.` }
    if (tab.driver === 'human') {
      return { ok: false, reason: 'human-has-control', message: 'The user has taken over this tab. Stop browser actions and wait for their next message.' }
    }
    // A hand-back inside the same turn does not free the tab: the agent step that was running when the human took over must end first.
    if (tab.takenInTurn !== undefined && tab.takenInTurn === this.#turn) {
      return { ok: false, reason: 'human-has-control', message: 'The user took over this tab during this turn. Wait for their next message before acting.' }
    }
    if (actor === 'subagent' && !this.#allowSubagents) {
      return { ok: false, reason: 'subagents-disabled', message: 'Subagents may not use the built-in browser. Ask the main agent.' }
    }
    if (url !== undefined) {
      let host: string
      try {
        const parsed = new URL(url)
        if (!['http:', 'https:'].includes(parsed.protocol)) return { ok: false, reason: 'blocked-origin', message: `Scheme ${parsed.protocol} is not allowed.` }
        host = parsed.hostname
      } catch {
        return { ok: false, reason: 'blocked-origin', message: 'Malformed URL.' }
      }
      if (ALWAYS_BLOCKED_HOSTS.some(p => hostMatches(host, p))) {
        return { ok: false, reason: 'blocked-origin', message: `${host} is a sign-in or payment page. Ask the user to act in the tab, then continue.` }
      }
      if (this.#allowOrigins.length > 0 && !this.#allowOrigins.some(p => hostMatches(host, p))) {
        return { ok: false, reason: 'blocked-origin', message: `${host} is not on the approved list.` }
      }
    }
    return { ok: true }
  }
}
