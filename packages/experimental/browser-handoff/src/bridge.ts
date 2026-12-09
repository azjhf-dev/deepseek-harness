/** Connects one page to the control registry and the annotation tray. @module */

import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { buildPacket, type AnnotationPacket, type AnnotationTray, type RawAnnotation, type Rect, type ScreenshotRef } from './annotation.ts'
import type { ControlRegistry } from './control.ts'

/** The subset of a Playwright `Page` the bridge uses. Kept structural so tests and other drivers can stand in. */
export interface PageLike {
  exposeBinding(name: string, callback: (source: unknown, payload: string) => unknown): Promise<void>
  addInitScript(script: { content: string }): Promise<void>
  evaluate(expression: string): Promise<unknown>
  screenshot(options: { clip?: Rect, type: 'png' | 'jpeg', quality?: number }): Promise<Uint8Array>
  url(): string
}

/** Page script template, read once. Contains a nonce placeholder; use {@link annotatorSource}. */
export const ANNOTATOR_SOURCE: string = readFileSync(new URL('./annotator-page.js', import.meta.url), 'utf8')

/** Page script with a per-attachment nonce; the host ignores binding calls that lack it. */
export function annotatorSource(nonce: string): string {
  if (!/^[\w-]{8,64}$/u.test(nonce)) throw new Error('invalid nonce')
  return ANNOTATOR_SOURCE.replace('__DSH_NONCE__', nonce)
}

/** Largest message the page may post. A page that exceeds it is ignored. */
export const MAX_MESSAGE_BYTES = 64_000

/** Bridge options. */
export interface BridgeOptions {
  control: ControlRegistry
  tray: AnnotationTray
  tabId: string
  /** Store screenshot bytes; return the handle the packet will carry. */
  saveScreenshot: (bytes: Uint8Array, mime: 'image/png' | 'image/jpeg') => Promise<ScreenshotRef>
  newId: () => string
  /** Called when a packet was added to the tray. */
  onPacket?: (packet: AnnotationPacket) => void
  /** Called when a packet was refused (tray full, empty comment, bad shape). */
  onRefused?: (reason: string) => void
}

const pad = 12

/** Clamp a clip to the viewport; Playwright rejects clips outside it. */
export function clipFor(rect: Rect, viewport: { width: number, height: number }): Rect {
  const x = Math.max(0, Math.floor(rect.x - pad))
  const y = Math.max(0, Math.floor(rect.y - pad))
  const right = Math.min(viewport.width, Math.ceil(rect.x + rect.width + pad))
  const bottom = Math.min(viewport.height, Math.ceil(rect.y + rect.height + pad))
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) }
}

/** Human-side page glue for one tab. */
export class HandoffBridge {
  readonly #page: PageLike
  readonly #o: BridgeOptions
  readonly #nonce = randomUUID()

  constructor(page: PageLike, options: BridgeOptions) {
    this.#page = page
    this.#o = options
  }

  /** Install the binding and script on this page and on every later navigation. */
  async attach(): Promise<void> {
    this.#o.control.open(this.#o.tabId)
    await this.#page.exposeBinding('__dshAnnotate', (_source, payload) => this.#receive(payload))
    const source = annotatorSource(this.#nonce)
    await this.#page.addInitScript({ content: source })
    await this.#page.evaluate(source)
    await this.syncStatus()
  }

  /** Turn annotate mode on or off. Only the human uses it, so it works in either control state. */
  async setAnnotating(on: boolean): Promise<void> {
    await this.#page.evaluate(`window.__dshAnnotator && window.__dshAnnotator.${on ? 'start' : 'stop'}()`)
  }

  /** Show the right pill for the current driver. */
  async syncStatus(): Promise<void> {
    const driver = this.#o.control.get(this.#o.tabId)?.driver ?? 'agent'
    await this.#page.evaluate(`window.__dshAnnotator && window.__dshAnnotator.setStatus(${JSON.stringify(driver)})`)
  }

  async #receive(payload: string): Promise<void> {
    if (typeof payload !== 'string' || payload.length > MAX_MESSAGE_BYTES) return
    let msg: { type?: string, n?: string, raw?: RawAnnotation, screenshot?: boolean }
    try { msg = JSON.parse(payload) as typeof msg } catch { return }
    if (msg.n !== this.#nonce) return
    if (msg.type !== 'annotation' || msg.raw === undefined || typeof msg.raw !== 'object') return
    const raw = msg.raw
    try {
      if (typeof raw.comment !== 'string' || typeof raw.pageUrl !== 'string' || raw.rect === undefined) throw new Error('malformed annotation')
      let shot: ScreenshotRef | undefined
      if (msg.screenshot === true || raw.kind === 'region') {
        const viewport = raw.viewport ?? { width: 1280, height: 800 }
        const bytes = await this.#page.screenshot({ clip: clipFor(raw.rect, viewport), type: 'png' })
        shot = await this.#o.saveScreenshot(bytes, 'image/png')
      }
      const packet = buildPacket(raw, this.#o.newId(), shot)
      if (!this.#o.tray.add(packet)) { this.#o.onRefused?.('tray full'); return }
      this.#o.onPacket?.(packet)
    } catch (error) {
      this.#o.onRefused?.(error instanceof Error ? error.message : 'invalid annotation')
    }
  }
}
