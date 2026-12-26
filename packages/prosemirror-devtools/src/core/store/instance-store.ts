import type { EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

import { getInspectionStateId } from '../state-id'
import type {
  DevtoolsDispatchEvent,
  DevtoolsDispatchListener,
  DevtoolsInstanceDescriptor,
  DevtoolsSnapshot,
  RegisteredProseMirrorInstance,
  TransactionRecord
} from '../types'
import {
  InstanceEntry,
  type InternalRegistrationOptions,
  type RemovedRecordReason
} from './instance-entry'
import { createInstancePublication } from './instance-publication'
import type { PluginTimingAggregates } from './plugin-timings'

type Listener = () => void

export interface InstanceStore {
  getSnapshot(): DevtoolsSnapshot
  subscribe(listener: Listener): () => void
  getActiveInstanceId(): string | null
  subscribeActiveInstance(listener: Listener): () => void
  getInstanceDescriptors(): readonly DevtoolsInstanceDescriptor[]
  subscribeInstanceDescriptors(listener: Listener): () => void
  getInstance(id: string): RegisteredProseMirrorInstance | undefined
  subscribeInstance(id: string, listener: Listener): () => void
  subscribeDispatch(listener: DevtoolsDispatchListener): () => void
  getEntry(id: string): InstanceEntry | undefined
  register(options: InternalRegistrationOptions, pluginTimings: PluginTimingAggregates): () => void
  unregister(id: string, view?: EditorView): void
  setActiveInstance(id: string): void
  clearTransactions(id: string): void
  pauseCapture(id: string, sessionId?: string): void
  resumeCapture(id: string, sessionId?: string): void
  recordGap(
    entry: InstanceEntry,
    options: { id: number; beforeState: EditorState; stateAfter: EditorState }
  ): void
  recordTransaction(
    entry: InstanceEntry,
    record: TransactionRecord,
    dispatch: { sequence: number; event: DevtoolsDispatchEvent }
  ): void
  markChanged(entry: InstanceEntry): void
  /**
   * Starts a synchronous notification batch for a recorded dispatch. Paired calls may nest because
   * a ProseMirror dispatch can trigger another dispatch before it returns.
   */
  beginBatch(): () => void
}

function assertRegistrable(
  existing: InstanceEntry | undefined,
  options: InternalRegistrationOptions
): void {
  if (!existing) return
  if (existing.view !== options.view) {
    throw new Error(
      `A ProseMirror editor with id "${options.id}" is already registered. ` +
        'Use a unique id or detach the previous editor first.'
    )
  }
  if (options.sessionId !== existing.sessionId) {
    throw new Error(
      `The ProseMirror editor "${options.id}" is already registered in another devtools session.`
    )
  }
}

export function createInstanceStore({
  sourceId,
  clearRecords,
  onRemove
}: {
  sourceId: string
  clearRecords(records: readonly TransactionRecord[]): void
  onRemove(instanceId: string): void
}): InstanceStore {
  const instances = new Map<string, InstanceEntry>()
  let activeInstanceId: string | null = null
  let nextGeneration = 0
  const { publishRecordedUpdate, publishNow, beginBatch, deferToMicrotask, ...readers } =
    createInstancePublication({ instances, readActiveInstanceId: () => activeInstanceId })

  const remove = (id: string, view?: EditorView): void => {
    const entry = instances.get(id)
    if (!entry || (view && entry.view !== view)) return
    entry.releaseDiagnostics?.()
    clearRecords(entry.transactions)
    instances.delete(id)
    onRemove(id)
    const activeInstanceChanged = activeInstanceId === id
    if (activeInstanceChanged) activeInstanceId = instances.keys().next().value ?? null
    publishNow({ instanceId: id, descriptorsChanged: true, activeInstanceChanged })
  }

  const releaseLease = (entry: InstanceEntry): void => {
    const replacedAfterForcedUnregister = instances.get(entry.id) !== entry
    if (replacedAfterForcedUnregister) return
    if (entry.dropRegistration()) remove(entry.id, entry.view)
  }

  const removeRecords = (
    entry: InstanceEntry,
    records: readonly TransactionRecord[],
    reason: RemovedRecordReason
  ): void => {
    clearRecords(records)
    entry.appendRemovedRecordGaps(records, reason)
  }

  const registerEntry = (
    options: InternalRegistrationOptions,
    pluginTimings: PluginTimingAggregates
  ): { entry: InstanceEntry; descriptorsChanged: boolean } => {
    const existing = instances.get(options.id)
    assertRegistrable(existing, options)
    const registeredAt = Date.now()
    if (existing) {
      const descriptorsChanged = existing.reconfigure(options)
      removeRecords(existing, existing.takeOverflow(), 'evicted')
      existing.updatedAt = registeredAt
      existing.refresh()
      return { entry: existing, descriptorsChanged }
    }
    const entry = new InstanceEntry({
      options,
      pluginTimings,
      registeredAt,
      target: {
        sourceId,
        editorId: options.id,
        sessionId: options.sessionId,
        generation: ++nextGeneration
      }
    })
    instances.set(options.id, entry)
    return { entry, descriptorsChanged: true }
  }

  const setCapturePaused = ({
    id,
    paused,
    sessionId
  }: {
    id: string
    paused: boolean
    sessionId: string | undefined
  }): void => {
    const entry = instances.get(id)
    if (!entry || (sessionId !== undefined && entry.sessionId !== sessionId)) return
    if (entry.setCapturePaused(paused)) publishRecordedUpdate(entry)
  }

  return {
    ...readers,
    getEntry: (id) => instances.get(id),
    register(options, pluginTimings) {
      const { entry, descriptorsChanged } = registerEntry(options, pluginTimings)
      if (options.captureProfile !== undefined) {
        entry.diagnostics?.configureBudgets?.(entry.capture.profile.budgets)
      }
      if (entry.diagnostics && !entry.releaseDiagnostics) {
        entry.releaseDiagnostics = entry.diagnostics.subscribe(() => {
          if (instances.get(entry.id) === entry) publishRecordedUpdate(entry)
        })
      }

      const activeInstanceChanged = activeInstanceId === null
      activeInstanceId ??= options.id
      publishNow({ instanceId: options.id, descriptorsChanged, activeInstanceChanged })

      let active = true
      return () => {
        if (!active) return
        active = false
        releaseLease(entry)
      }
    },
    unregister: remove,
    setActiveInstance(id) {
      if (!instances.has(id)) {
        throw new Error(`Cannot activate unknown ProseMirror editor "${id}".`)
      }
      if (activeInstanceId === id) return
      activeInstanceId = id
      publishNow({ activeInstanceChanged: true })
    },
    clearTransactions(id) {
      const entry = instances.get(id)
      if (!entry) return
      removeRecords(entry, entry.transactions, 'cleared')
      entry.transactions = []
      entry.pluginTimings.clear()
      entry.touch()
      entry.commitRevision()
      publishNow({ instanceId: id })
    },
    pauseCapture: (id, sessionId) => setCapturePaused({ id, paused: true, sessionId }),
    resumeCapture: (id, sessionId) => setCapturePaused({ id, paused: false, sessionId }),
    recordGap(entry, { id, beforeState, stateAfter }) {
      entry.appendGap({
        reason: 'paused',
        firstDispatchId: id,
        lastDispatchId: id,
        stateBeforeId: getInspectionStateId(beforeState),
        stateAfterId: getInspectionStateId(stateAfter)
      })
      entry.touch()
      publishRecordedUpdate(entry)
    },
    recordTransaction(entry, record, dispatch) {
      removeRecords(entry, entry.insertTransaction(record), 'evicted')
      entry.touch()
      publishRecordedUpdate(entry, dispatch)
    },
    markChanged(entry) {
      deferToMicrotask()
      entry.touch()
      publishRecordedUpdate(entry)
    },
    beginBatch
  }
}
