/** Shared-tab control and annotation packets for the dsh built-in browser. @module */

export * from './annotation.ts'
export * from './control.ts'
export * from './guard.ts'
export { ANNOTATOR_SOURCE, HandoffBridge, annotatorSource, MAX_MESSAGE_BYTES, clipFor } from './bridge.ts'
export type { BridgeOptions, PageLike } from './bridge.ts'
export { DebuggerPage } from './electron.ts'
export type { DebuggerLike, DebuggerPageOptions } from './electron.ts'
