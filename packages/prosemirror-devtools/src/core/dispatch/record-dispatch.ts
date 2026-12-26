import type { EditorState, Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

import { getDiagnosticsRecorder } from '../diagnostics'
import { reportInspectorFailure } from '../report-failure'
import { prosemirrorDevtoolsStore } from '../store/create-devtools-store'
import { monotonicNow } from '../store/transaction-measurement'
import type {
  AttachProseMirrorDevtoolsOptions,
  DevtoolsStore,
  FinishTransactionMeasurement,
  TransactionMeasurement
} from '../types'
import { claimDispatchCapture } from './capture-owner'
import { createCustomDispatchObserver } from './observe-custom-dispatch'

/**
 * Receives the exact transactions returned by the root `applyTransaction` call. `undefined`
 * represents an unknown outcome; an empty array represents a transaction that was filtered out.
 */
export type CaptureAppliedTransactions = (transactions: readonly Transaction[] | undefined) => void

export type RecordSynchronousDispatchOptions = {
  store: DevtoolsStore
  options: AttachProseMirrorDevtoolsOptions
  transaction: Transaction
  /** Editor state captured immediately before dispatch begins. */
  beforeState: EditorState
  /** Reads the editor state again after dispatch succeeds or throws. */
  getState: () => EditorState
  /** Performs the dispatch and records any phases visible to its implementation. */
  run: (
    measurement: TransactionMeasurement,
    captureAppliedTransactions: CaptureAppliedTransactions
  ) => void
}

/**
 * Runs one synchronous dispatch inside the common transaction-recording lifecycle.
 *
 * Both default and custom dispatchers use this boundary so they produce records with identical
 * before/after-state and error semantics. A thrown value is captured for the record and then
 * rethrown unchanged; `finishTransaction` always runs so failed editor work is visible in the
 * devtools as well.
 */
export function recordSynchronousDispatch({
  store,
  options,
  transaction,
  beforeState,
  getState,
  run
}: RecordSynchronousDispatchOptions): void {
  const measurement = store.beginTransaction(
    options.id,
    transaction,
    beforeState,
    options.performanceMarks ?? true,
    options.performanceExtension,
    options.sessionId
  )
  const diagnostics = getDiagnosticsRecorder(options.diagnostics)
  const target = store.getInstance(options.id)?.inspection?.target
  diagnostics?.recordDispatch({
    instanceId: options.id,
    id: measurement.id,
    sessionId: measurement.sessionId,
    generation: target?.generation
  })
  let appliedTransactions: readonly Transaction[] | undefined
  let error: unknown
  let didThrow = false

  try {
    run(measurement, (transactions) => {
      appliedTransactions = transactions
    })
  } catch (caught) {
    error = caught
    didThrow = true
    throw caught
  } finally {
    let stateAfter = beforeState
    let captureError: unknown
    try {
      stateAfter = getState()
    } catch (caught) {
      captureError = caught
    }
    try {
      diagnostics?.observeDocument(stateAfter.doc)
      const result: FinishTransactionMeasurement = { stateAfter }
      if (appliedTransactions !== undefined) result.appliedTransactions = appliedTransactions
      if (didThrow) result.error = error
      if (captureError !== undefined) result.captureError = captureError
      store.finishTransaction(measurement, result)
    } catch (caught) {
      reportInspectorFailure('Dispatch capture failed', caught)
    }
  }
}

/** Records a transaction while allowing the caller's dispatcher to retain control of execution. */
export type ProseMirrorDispatchRecorder = Readonly<{
  /** Runs `dispatch` synchronously and records all state/view work that can be observed. */
  record: (transaction: Transaction, dispatch: () => void) => void
  dispose(): void
}>

export interface ProseMirrorDispatchRecorderOptions extends AttachProseMirrorDevtoolsOptions {
  getState?: () => EditorState
}

/**
 * Creates an adapter for framework dispatch middleware without replacing the framework's own
 * dispatcher. Public EditorState and EditorView methods are observed only for the duration of each
 * synchronous `record` call; deferred work remains unattributed.
 */
export function createProseMirrorDispatchRecorder(
  options: ProseMirrorDispatchRecorderOptions
): ProseMirrorDispatchRecorder {
  const release = claimDispatchCapture(options.view, 'middleware')
  const recorder = createCustomDispatchRecorder(options)
  return {
    record: recorder.record,
    dispose() {
      recorder.dispose()
      release()
    }
  }
}

export function createCustomDispatchRecorder(
  options: ProseMirrorDispatchRecorderOptions
): ProseMirrorDispatchRecorder {
  const store = options.store ?? prosemirrorDevtoolsStore
  const view = options.view
  const getState = options.getState ?? (() => view.state)
  const observer = createCustomDispatchObserver(view, options.getState)
  let active = true

  return {
    dispose() {
      active = false
    },
    record(transaction, dispatch) {
      if (!active) {
        dispatch()
        return
      }
      const beforeState = getState()
      recordSynchronousDispatch({
        store,
        options,
        transaction,
        beforeState,
        getState,
        run(measurement, captureAppliedTransactions) {
          const session = observer.begin(transaction, beforeState)
          const startedAt = monotonicNow()
          try {
            dispatch()
          } finally {
            const duration = monotonicNow() - startedAt
            const observation = session.finish()
            store.recordPhase(measurement, 'customDispatch', duration, startedAt)
            for (const timing of observation.applyTimings) {
              store.recordPhase(measurement, 'apply', timing.duration, timing.startedAt)
            }
            for (const timing of observation.viewUpdateTimings) {
              store.recordPhase(measurement, 'viewUpdate', timing.duration, timing.startedAt)
            }
            captureAppliedTransactions(observation.appliedTransactions)
          }
        }
      })
    }
  }
}

/**
 * Implements ProseMirror's default dispatch algorithm while recording its two explicit phases:
 * apply the transaction to the current state, then commit the resulting state to the view.
 */
export function recordDefaultDispatch({
  options,
  store,
  view,
  transaction
}: {
  options: AttachProseMirrorDevtoolsOptions
  store: DevtoolsStore
  view: EditorView
  transaction: Transaction
}): void {
  const beforeState = view.state
  recordSynchronousDispatch({
    store,
    options,
    transaction,
    beforeState,
    getState: () => view.state,
    run(measurement, captureAppliedTransactions) {
      const applyStartedAt = monotonicNow()
      let applied: ReturnType<EditorState['applyTransaction']>
      try {
        applied = beforeState.applyTransaction(transaction)
      } finally {
        store.recordPhase(measurement, 'apply', monotonicNow() - applyStartedAt, applyStartedAt)
      }
      captureAppliedTransactions(applied.transactions)

      const updateStartedAt = monotonicNow()
      try {
        view.updateState(applied.state)
      } finally {
        store.recordPhase(
          measurement,
          'viewUpdate',
          monotonicNow() - updateStartedAt,
          updateStartedAt
        )
      }
    }
  })
}
