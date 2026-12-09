/** Lease-scoped browser operations and one main-process event subscription per window. */
import { ipcRenderer } from 'electron'
import type { DesktopBrowserAnnotation, DesktopBrowserBridge, DesktopBrowserLeaseId } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { DESKTOP_IPC } from './ipc.ts'

/** @returns browser operations that expose neither IPC nor Electron objects. */
export function createDesktopBrowserBridge(): DesktopBrowserBridge {
  const listeners = new Map<DesktopBrowserLeaseId, Set<(url: string) => void>>()
  ipcRenderer.on(DESKTOP_IPC.browserOpenRequested, (_event, request: unknown) => {
    if (typeof request !== 'object' || request === null || !('lease' in request) || !('url' in request)
      || typeof request.lease !== 'string' || typeof request.url !== 'string') return
    const callbacks = listeners.get(request.lease as DesktopBrowserLeaseId)
    if (callbacks === undefined) return
    for (const callback of [...callbacks]) {
      try { callback(request.url) }
      catch (error) { console.error('Desktop browser link handler failed', error) }
    }
  })
  const annotationListeners = new Map<DesktopBrowserLeaseId, Set<(annotation: DesktopBrowserAnnotation) => void>>()
  ipcRenderer.on(DESKTOP_IPC.browserHandoffAnnotation, (_event, message: unknown) => {
    if (typeof message !== 'object' || message === null) return
    const { lease, annotation } = message as { lease?: unknown, annotation?: Partial<DesktopBrowserAnnotation> }
    if (typeof lease !== 'string' || annotation === undefined) return
    const { id, label, title, comment, text } = annotation
    if (typeof id !== 'string' || typeof label !== 'string' || typeof title !== 'string'
      || typeof comment !== 'string' || typeof text !== 'string') return
    for (const callback of [...(annotationListeners.get(lease as DesktopBrowserLeaseId) ?? [])]) {
      try { callback({ id, label, title, comment, text }) }
      catch (error) { console.error('Desktop browser annotation handler failed', error) }
    }
  })
  return {
    handoff: {
      setDriver: (lease, driver) => ipcRenderer.invoke(DESKTOP_IPC.browserHandoffDriver, lease, driver) as ReturnType<NonNullable<DesktopBrowserBridge['handoff']>['setDriver']>,
      setAnnotating: (lease, on) => ipcRenderer.invoke(DESKTOP_IPC.browserHandoffAnnotate, lease, on) as Promise<void>,
      onAnnotation(lease, listener) {
        let set = annotationListeners.get(lease)
        if (set === undefined) { set = new Set(); annotationListeners.set(lease, set) }
        set.add(listener)
        return () => { set.delete(listener); if (set.size === 0 && annotationListeners.get(lease) === set) annotationListeners.delete(lease) }
      },
    },
    acquire: workspace => ipcRenderer.invoke(DESKTOP_IPC.browserAcquire, workspace) as ReturnType<DesktopBrowserBridge['acquire']>,
    release: lease => ipcRenderer.invoke(DESKTOP_IPC.browserRelease, lease) as Promise<void>,
    onOpenRequested(lease, listener) {
      let callbacks = listeners.get(lease)
      if (callbacks === undefined) { callbacks = new Set(); listeners.set(lease, callbacks) }
      callbacks.add(listener)
      return () => {
        callbacks.delete(listener)
        if (callbacks.size === 0 && listeners.get(lease) === callbacks) listeners.delete(lease)
      }
    },
  }
}
