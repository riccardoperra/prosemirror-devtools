import type { Node as ProseMirrorNode } from 'prosemirror-model'

import type { CaptureBudgets } from '../../inspection/types'
import { resolveRetentionLimit } from '../capture'
import type {
  DecorationObservation,
  DevtoolsDiagnosticsSnapshot,
  DevtoolsNodeViewTracker,
  DiagnosticDispatchObservation,
  DiagnosticEventSource,
  NodeViewOrigin
} from '../diagnostics'
import { reportInspectorFailure } from '../report-failure'
import { monotonicNow } from '../store/transaction-measurement'
import { DecorationLog } from './decoration-log'
import { type DiagnosticDispatch, DiagnosticEventLog } from './event-log'
import { describeError } from './metadata'
import { NodeViewLog, readPositionReader, TrackedNodeView } from './node-view-log'

export type DiagnosticsBudgets = Pick<CaptureBudgets, 'events' | 'decorations' | 'nodeViews'>

export class DiagnosticsCapture {
  readonly #events = new DiagnosticEventLog()
  readonly #decorations = new DecorationLog()
  readonly #nodeViews = new NodeViewLog()
  readonly #listeners = new Set<() => void>()
  #budgets: DiagnosticsBudgets
  #disposed = false
  #paused = false
  #version = 0
  #pluginsInstrumented = false
  #instrumentedPluginCount = 0
  #currentDocument: WeakRef<ProseMirrorNode> | undefined
  #snapshot: DevtoolsDiagnosticsSnapshot = {
    version: 0,
    events: [],
    decorations: [],
    nodeViews: [],
    instrumentation: { instrumented: false, plugins: 0 }
  }

  constructor(requestedLimit: number | undefined) {
    const limit = resolveRetentionLimit(requestedLimit)
    this.#budgets = { events: limit, decorations: limit, nodeViews: limit }
  }

  get snapshot(): DevtoolsDiagnosticsSnapshot {
    return this.#snapshot
  }

  budgets(): DiagnosticsBudgets {
    return { ...this.#budgets }
  }

  subscribe(listener: () => void): () => void {
    if (this.#disposed) return () => {}
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  setPaused(paused: boolean): void {
    this.#paused = paused
    this.#publish()
  }

  configureBudgets(budgets: DiagnosticsBudgets): void {
    this.#budgets = {
      events: resolveRetentionLimit(budgets.events),
      decorations: resolveRetentionLimit(budgets.decorations),
      nodeViews: resolveRetentionLimit(budgets.nodeViews)
    }
    this.#events.trim(this.#budgets.events)
    this.#decorations.trim(this.#budgets.decorations)
    this.#nodeViews.trim(this.#budgets.nodeViews)
    this.#publish()
  }

  clearEvents(): void {
    this.#events.clear()
    this.#publish()
  }

  clearNodeViews(): void {
    this.#nodeViews.clearDestroyedAndResetCounters()
    this.#publish()
  }

  traceEvent<T>(source: DiagnosticEventSource, args: readonly unknown[], run: () => T): T {
    if (!this.#isCapturing()) return run()
    const startedAt = monotonicNow()
    const event = this.#events.begin(source, args)
    try {
      const result = run()
      event.handled = typeof result === 'boolean' ? result : null
      return result
    } catch (error) {
      event.error = describeError(error)
      throw error
    } finally {
      this.#events.settle(event)
      if (this.#isCapturing()) {
        event.duration = Math.max(0, monotonicNow() - startedAt)
        this.#events.retain(event, this.#budgets.events)
        this.#publish()
      }
    }
  }

  recordDispatch({ instanceId, id, sessionId, generation }: DiagnosticDispatchObservation): void {
    if (!this.#isCapturing()) return
    const dispatch: DiagnosticDispatch = { instanceId, id }
    if (sessionId !== undefined) dispatch.sessionId = sessionId
    if (generation !== undefined) dispatch.generation = generation
    this.#events.attachDispatch(dispatch, this.#budgets.events)
  }

  registerInstrumentedPlugins(count: number): void {
    if (this.#disposed) return
    this.#pluginsInstrumented = true
    this.#instrumentedPluginCount += Math.max(0, count)
    this.#publish()
  }

  observeDocument(doc: ProseMirrorNode): void {
    if (this.#disposed) return
    this.#currentDocument = new WeakRef(doc)
    this.#publish()
  }

  observeDecorations(observation: DecorationObservation): void {
    if (!this.#isCapturing()) return
    if (this.#decorations.observe(observation, this.#budgets.decorations) === 'unreadable') return
    this.#currentDocument = new WeakRef(observation.doc)
    this.#publish()
  }

  trackNodeView(origin: NodeViewOrigin): DevtoolsNodeViewTracker {
    const id = this.#nodeViews.reserveId()
    let positionReaderKeptAliveUntilDestroy = readPositionReader(origin.getPos)
    if (this.#isCapturing()) {
      this.#nodeViews.add(
        new TrackedNodeView({ id, origin, positionReader: positionReaderKeptAliveUntilDestroy }),
        this.#budgets.nodeViews
      )
    }
    return {
      run: (operation, run) => {
        const view = this.#nodeViews.get(id)
        if (!this.#isCapturing() || !view) return run()
        if (operation === 'destroy') positionReaderKeptAliveUntilDestroy = undefined
        try {
          return view.measure(operation, run)
        } finally {
          this.#publish()
        }
      }
    }
  }

  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#events.dispose()
    this.#decorations.clear()
    this.#nodeViews.clear()
    this.#currentDocument = undefined
    this.#snapshot = { version: ++this.#version, events: [], decorations: [], nodeViews: [] }
    this.#notifySubscribers()
    this.#listeners.clear()
  }

  #isCapturing(): boolean {
    return !this.#disposed && !this.#paused
  }

  #publish(): void {
    if (this.#disposed) return
    const currentDocument = this.#currentDocument?.deref()
    this.#snapshot = {
      version: ++this.#version,
      events: this.#events.retained,
      decorations: this.#decorations.publishFor(currentDocument),
      nodeViews: this.#nodeViews.publish(),
      retention: {
        paused: this.#paused,
        events: this.#events.retention(),
        decorations: { truncated: this.#decorations.truncated },
        nodeViews: this.#nodeViews.retention()
      },
      instrumentation: {
        instrumented: this.#pluginsInstrumented,
        plugins: this.#instrumentedPluginCount
      }
    }
    this.#notifySubscribers()
  }

  #notifySubscribers(): void {
    for (const listener of Array.from(this.#listeners)) {
      try {
        listener()
      } catch (error) {
        reportInspectorFailure('Diagnostics subscriber failed', error)
      }
    }
  }
}
