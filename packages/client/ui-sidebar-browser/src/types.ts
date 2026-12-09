/** Type-only Electron bridge declarations shared by the desktop shell and browser provider. */
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Main-issued identity of one guest reservation. */
export type DesktopBrowserLeaseId = Branded<'DesktopBrowserLeaseId'>

/** A guest's approved, process-local storage partition. */
export interface DesktopBrowserReservation {
  readonly lease: DesktopBrowserLeaseId
  readonly partition: string
}

/** Main-approved request to open an HTTP(S) page from an existing guest. */
export interface DesktopBrowserOpenRequest {
  readonly lease: DesktopBrowserLeaseId
  readonly url: string
}

/** Who is driving a guest tab. */
export type DesktopBrowserDriver = 'agent' | 'human'

/** One annotation ready for the composer; `text` is the bounded, escaped packet block. */
export interface DesktopBrowserAnnotation {
  readonly id: string
  readonly label: string
  readonly title: string
  readonly comment: string
  readonly text: string
}

/** Optional take-over and annotation operations; absent when the desktop build lacks them. */
export interface DesktopBrowserHandoffBridge {
  /** @param driver - `human` takes the tab over; `agent` hands it back. @returns the new driver. */
  setDriver(lease: DesktopBrowserLeaseId, driver: DesktopBrowserDriver): Promise<DesktopBrowserDriver>
  /** @param on - show or hide the in-page annotator. */
  setAnnotating(lease: DesktopBrowserLeaseId, on: boolean): Promise<void>
  /** @returns unsubscribe callback. Annotations arrive already bounded and scrubbed. */
  onAnnotation(lease: DesktopBrowserLeaseId, listener: (annotation: DesktopBrowserAnnotation) => void): () => void
}

/** Origin-scoped operations; no Electron objects or arbitrary IPC cross this interface. */
export interface DesktopBrowserBridge {
  /** @param workspace - resolved storage account. @returns one approved guest reservation. */
  acquire(workspace: string): Promise<DesktopBrowserReservation>
  /** @param lease - the caller's reservation. @returns after its guest has been destroyed. */
  release(lease: DesktopBrowserLeaseId): Promise<void>
  /** @param lease - originating guest. @param listener - approved URL consumer. @returns unsubscribe callback. */
  onOpenRequested(lease: DesktopBrowserLeaseId, listener: (url: string) => void): () => void
  /** Experimental shared-tab control and annotation. */
  readonly handoff?: DesktopBrowserHandoffBridge
}
