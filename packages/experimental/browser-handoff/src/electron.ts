/** Chrome DevTools Protocol adapter for Electron guests: a `PageLike` over `webContents.debugger`. @module */

import type { PageLike } from './bridge.ts'
import type { Rect } from './annotation.ts'

/**
 * The subset of Electron's `Debugger` the adapter uses. Electron's `webContents.debugger` satisfies it.
 * `message` listeners receive `(event, method, params, sessionId?)`.
 */
export interface DebuggerLike {
  isAttached(): boolean
  attach(protocolVersion?: string): void
  sendCommand(method: string, params?: Record<string, unknown>): Promise<unknown>
  on(event: 'message', listener: (event: unknown, method: string, params: unknown, sessionId?: string) => void): unknown
  removeListener(event: 'message', listener: (event: unknown, method: string, params: unknown, sessionId?: string) => void): unknown
}

/** Options for {@link DebuggerPage}. */
export interface DebuggerPageOptions {
  /** Current guest URL, for example `() => webContents.getURL()`. */
  url: () => string
}

interface BindingCalled { name?: string, payload?: unknown, executionContextId?: number }
interface EvalResult { exceptionDetails?: { text?: string, exception?: { description?: string } } }

/**
 * Drives one Electron guest through CDP so the shared {@link HandoffBridge} works unchanged.
 * Attaches the debugger on `connect()` only if nothing else has; it never detaches one it did not attach.
 * Electron allows one debugger client per webContents, so this and an open DevTools window can conflict.
 */
export class DebuggerPage implements PageLike {
  readonly #dbg: DebuggerLike
  readonly #url: () => string
  readonly #bindings = new Map<string, (source: unknown, payload: string) => unknown>()
  #listening = false
  readonly #onMessage = (_event: unknown, method: string, params: unknown): void => {
    if (method !== 'Runtime.bindingCalled') return
    const call = params as BindingCalled
    if (typeof call.name !== 'string' || typeof call.payload !== 'string') return
    const callback = this.#bindings.get(call.name)
    if (callback === undefined) return
    void Promise.resolve(callback({ executionContextId: call.executionContextId }, call.payload)).catch(() => {})
  }

  constructor(debuggerLike: DebuggerLike, options: DebuggerPageOptions) {
    this.#dbg = debuggerLike
    this.#url = options.url
  }

  /** Attach if needed and enable the domains the bridge needs. Safe to call twice. */
  async connect(): Promise<void> {
    if (!this.#dbg.isAttached()) this.#dbg.attach('1.3')
    if (!this.#listening) {
      this.#dbg.on('message', this.#onMessage)
      this.#listening = true
    }
    await this.#dbg.sendCommand('Page.enable')
    await this.#dbg.sendCommand('Runtime.enable')
  }

  /** Stop listening. The debugger itself stays attached; its owner detaches it. */
  disconnect(): void {
    if (!this.#listening) return
    this.#dbg.removeListener('message', this.#onMessage)
    this.#listening = false
  }

  async exposeBinding(name: string, callback: (source: unknown, payload: string) => unknown): Promise<void> {
    this.#bindings.set(name, callback)
    await this.connect()
    await this.#dbg.sendCommand('Runtime.addBinding', { name })
  }

  async addInitScript(script: { content: string }): Promise<void> {
    await this.connect()
    await this.#dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: script.content })
  }

  async evaluate(expression: string): Promise<unknown> {
    const result = await this.#dbg.sendCommand('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }) as EvalResult & { result?: { value?: unknown } }
    if (result.exceptionDetails !== undefined) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'evaluate failed')
    }
    return result.result?.value
  }

  async screenshot(options: { clip?: Rect, type: 'png' | 'jpeg', quality?: number }): Promise<Uint8Array> {
    const params: Record<string, unknown> = { format: options.type, fromSurface: true }
    if (options.quality !== undefined) params.quality = options.quality
    if (options.clip !== undefined) params.clip = { ...options.clip, scale: 1 }
    const { data } = await this.#dbg.sendCommand('Page.captureScreenshot', params) as { data: string }
    return Uint8Array.from(Buffer.from(data, 'base64'))
  }

  url(): string { return this.#url() }
}
