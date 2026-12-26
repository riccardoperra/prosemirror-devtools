import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { DecorationSource, NodeView } from 'prosemirror-view'

import type { CaptureBudgets } from '../inspection/types'
import { DiagnosticsCapture } from './diagnostic-capture/diagnostics-capture'
import type { SafeMetadata } from './diagnostic-capture/metadata'

export interface DevtoolsDiagnosticsOptions {
  /** Maximum retained events, NodeViews, decoration sources, and ranges per source. Defaults to 200. */
  limit?: number
}

export interface DevtoolsDiagnosticEvent {
  id: number
  parentId: number | null
  kind: 'prop' | 'dom-event' | 'command'
  name: string
  pluginKey: string | null
  pluginLabel: string | null
  timestamp: number
  duration: number
  handled: boolean | null
  error: string | null
  metadata: SafeMetadata
  dispatches: readonly {
    instanceId: string
    id: number
    sessionId?: string
    generation?: number
  }[]
}

export interface DevtoolsDecorationRange {
  from: number
  to: number
  kind: 'inline' | 'node' | 'widget'
  spec: SafeMetadata
}

export interface DevtoolsDecorationSource {
  id: string
  pluginKey: string
  pluginLabel: string
  observedAt: number
  stale: boolean
  ranges: readonly DevtoolsDecorationRange[]
}

export interface DevtoolsNodeViewRecord {
  id: number
  pluginKey: string
  pluginLabel: string
  nodeType: string
  position: number | null
  createdAt: number
  updatedAt: number
  destroyed: boolean
  updates: number
  destroys: number
  totalDuration: number
  lastDuration: number
  error: string | null
}

export interface DevtoolsDiagnosticsSnapshot {
  version: number
  events: readonly DevtoolsDiagnosticEvent[]
  decorations: readonly DevtoolsDecorationSource[]
  nodeViews: readonly DevtoolsNodeViewRecord[]
  retention?: {
    readonly paused: boolean
    readonly events: {
      readonly observed: number
      readonly discarded: number
      readonly firstRetainedId: number | null
    }
    readonly decorations: { readonly truncated: boolean }
    readonly nodeViews: { readonly observed: number; readonly discarded: number }
  }
  /**
   * Whether `instrumentProseMirrorPlugins` ran with this controller, and how many plugins it
   * wrapped. Plugin hooks, input handlers, decorations and NodeViews are observed only through
   * instrumented plugins. External controllers may omit this field; then coverage is unknown.
   */
  instrumentation?: { readonly instrumented: boolean; readonly plugins: number }
}

/**
 * Explains why plugin-level observations are missing, or returns `null` when plugins are
 * instrumented or the controller does not report instrumentation.
 */
export function uninstrumentedPluginsReason(
  snapshot: DevtoolsDiagnosticsSnapshot | undefined
): string | null {
  return snapshot?.instrumentation?.instrumented === false
    ? 'Plugin hooks and input handlers are not instrumented for this session, so handler events, decorations and NodeViews are not captured. Only commands traced with diagnostics.traceCommand are recorded. Pass the plugins through session.instrumentPlugins before creating the EditorState.'
    : null
}

export interface DevtoolsDiagnosticsController {
  getSnapshot(): DevtoolsDiagnosticsSnapshot
  subscribe(listener: () => void): () => void
  clearEvents(): void
  /** Remove destroyed records and reset live counters without disabling their tracking. */
  clearNodeViews(): void
  /** Trace one synchronous command invocation. Deferred work is outside this trace. */
  traceCommand<T>(name: string, run: () => T): T
  setCapturePaused?(paused: boolean): void
  configureBudgets?(budgets: Pick<CaptureBudgets, 'events' | 'decorations' | 'nodeViews'>): void
  getBudgets?(): Pick<CaptureBudgets, 'events' | 'decorations' | 'nodeViews'>
  dispose(): void
}

export type DiagnosticEventSource = Pick<
  DevtoolsDiagnosticEvent,
  'kind' | 'name' | 'pluginKey' | 'pluginLabel'
>

const timedNodeViewMethods = [
  'update',
  'selectNode',
  'deselectNode',
  'setSelection',
  'stopEvent',
  'ignoreMutation',
  'destroy'
] as const satisfies readonly (keyof NodeView)[]

type TimedNodeViewMethod = (typeof timedNodeViewMethods)[number]
export type NodeViewOperation = 'create' | TimedNodeViewMethod

const timedMethods = new Set<PropertyKey>(timedNodeViewMethods)

export function isTimedNodeViewMethod(property: PropertyKey): property is TimedNodeViewMethod {
  return timedMethods.has(property)
}

export interface DevtoolsNodeViewTracker {
  run<T>(operation: NodeViewOperation, run: () => T): T
}

export interface DecorationObservation {
  pluginKey: string
  pluginLabel: string
  doc: ProseMirrorNode
  source: DecorationSource | null | undefined
}

export interface NodeViewOrigin {
  pluginKey: string
  pluginLabel: string
  nodeType: string
  getPos: unknown
}

export interface DiagnosticDispatchObservation {
  instanceId: string
  id: number
  sessionId?: string | undefined
  generation?: number | undefined
}

export interface DevtoolsDiagnosticsRecorder {
  traceEvent<T>(source: DiagnosticEventSource, args: readonly unknown[], run: () => T): T
  observeDecorations(observation: DecorationObservation): void
  nodeView(origin: NodeViewOrigin): DevtoolsNodeViewTracker
  recordDispatch(dispatch: DiagnosticDispatchObservation): void
  observeDocument(doc: ProseMirrorNode): void
  /** Counts plugins wrapped with this controller so readers can report missing coverage. */
  registerInstrumentedPlugins(count: number): void
}

const recorders = new WeakMap<DevtoolsDiagnosticsController, DevtoolsDiagnosticsRecorder>()

export function getDiagnosticsRecorder(
  diagnostics: DevtoolsDiagnosticsController | undefined
): DevtoolsDiagnosticsRecorder | undefined {
  return diagnostics ? recorders.get(diagnostics) : undefined
}

/** Opt-in bounded capture independent of transaction history and panel rendering. */
export function createProseMirrorDevtoolsDiagnostics(
  options: DevtoolsDiagnosticsOptions = {}
): DevtoolsDiagnosticsController {
  const capture = new DiagnosticsCapture(options.limit)
  const controller: DevtoolsDiagnosticsController = {
    getBudgets: () => capture.budgets(),
    setCapturePaused: (paused) => capture.setPaused(paused),
    configureBudgets: (budgets) => capture.configureBudgets(budgets),
    getSnapshot: () => capture.snapshot,
    subscribe: (listener) => capture.subscribe(listener),
    clearEvents: () => capture.clearEvents(),
    clearNodeViews: () => capture.clearNodeViews(),
    traceCommand: (name, run) =>
      capture.traceEvent({ kind: 'command', name, pluginKey: null, pluginLabel: null }, [], run),
    dispose() {
      capture.dispose()
      recorders.delete(controller)
    }
  }
  recorders.set(controller, {
    traceEvent: (source, args, run) => capture.traceEvent(source, args, run),
    recordDispatch: (dispatch) => capture.recordDispatch(dispatch),
    registerInstrumentedPlugins: (count) => capture.registerInstrumentedPlugins(count),
    observeDocument: (doc) => capture.observeDocument(doc),
    observeDecorations: (observation) => capture.observeDecorations(observation),
    nodeView: (origin) => capture.trackNodeView(origin)
  })
  return controller
}
