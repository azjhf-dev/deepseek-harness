/** Main-process take-over and annotation for Sidebar guests, built on the experimental browser-handoff core. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, type WebContents } from 'electron'
import {
  AnnotationTray, ControlRegistry, DebuggerPage, HandoffBridge, renderPackets,
  type AnnotationPacket, type DebuggerLike,
} from '@deepseek-ai/dsh-experimental-browser-handoff'
import type { DesktopBrowserAnnotation, DesktopBrowserDriver } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { DESKTOP_IPC } from './ipc.ts'
import type { DesktopBrowserGuests } from './browser-guests.ts'

interface Entry { readonly bridge: HandoffBridge, readonly page: DebuggerPage, readonly tabId: string, readonly guest: WebContents }

/** Owns one handoff bridge per guest lease. A lease's guest is only reachable by the window that owns it. */
export class DesktopBrowserHandoff {
  readonly control = new ControlRegistry()
  readonly tray = new AnnotationTray()
  private readonly entries = new Map<string, Entry>()

  constructor(private readonly guests: DesktopBrowserGuests) {}

  async setDriver(owner: WebContents, lease: unknown, driver: unknown): Promise<DesktopBrowserDriver> {
    if (driver !== 'human' && driver !== 'agent') throw new Error('desktop browser handoff: invalid driver')
    const entry = await this.entry(owner, lease)
    if (driver === 'human') this.control.takeOver(entry.tabId)
    else this.control.handBack(entry.tabId)
    await entry.bridge.syncStatus()
    return driver
  }

  async setAnnotating(owner: WebContents, lease: unknown, on: unknown): Promise<void> {
    if (typeof on !== 'boolean') throw new Error('desktop browser handoff: invalid flag')
    const entry = await this.entry(owner, lease)
    await entry.bridge.setAnnotating(on)
  }

  /** Drop state for a released lease. */
  forget(lease: unknown): void {
    if (typeof lease !== 'string') return
    const entry = this.entries.get(lease)
    if (entry === undefined) return
    entry.page.disconnect()
    this.entries.delete(lease)
    this.control.close(entry.tabId)
  }

  private async entry(owner: WebContents, lease: unknown): Promise<Entry> {
    const guest = this.guests.guestOf(owner, lease)
    if (guest === undefined || typeof lease !== 'string') throw new Error('desktop browser handoff: guest is not available')
    const held = this.entries.get(lease)
    // A guest recreated under the same lease must not reuse a bridge bound to the destroyed one.
    if (held !== undefined && held.guest === guest) return held
    held?.page.disconnect()
    const page = new DebuggerPage(guest.debugger as unknown as DebuggerLike, { url: () => guest.getURL() })
    const dir = join(app.getPath('temp'), 'dsh-annotations')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tabId = lease
    const bridge = new HandoffBridge(page, {
      control: this.control, tray: this.tray, tabId, newId: () => randomUUID(),
      saveScreenshot: async (bytes, mime) => {
        const id = randomUUID()
        const path = join(dir, `${id}.${mime === 'image/png' ? 'png' : 'jpg'}`)
        writeFileSync(path, bytes, { mode: 0o600 })
        return { attachmentId: id, mime, bytes: bytes.length, path }
      },
      onPacket: (packet) => { this.deliver(owner, lease, packet) },
    })
    await bridge.attach()
    const entry: Entry = { bridge, page, tabId, guest }
    this.entries.set(lease, entry)
    return entry
  }

  private deliver(owner: WebContents, lease: string, packet: AnnotationPacket): void {
    // The composer owns the packet from here; the tray only enforces the per-turn cap.
    this.tray.remove(packet.id)
    if (owner.isDestroyed()) return
    const annotation: DesktopBrowserAnnotation = {
      id: packet.id,
      label: packet.kind === 'region' ? 'Region' : `<${packet.tag ?? 'element'}>`,
      title: packet.selector ?? packet.pageUrl,
      comment: packet.comment,
      text: renderPackets([packet], undefined),
    }
    owner.send(DESKTOP_IPC.browserHandoffAnnotation, { lease, annotation })
  }
}
