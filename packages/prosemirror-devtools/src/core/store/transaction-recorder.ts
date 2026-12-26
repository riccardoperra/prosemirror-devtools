import type { EditorState, Transaction } from 'prosemirror-state'

import { serializeInspectorEvidence } from '../../inspection/serialization'
import type {
  InspectionEvidence,
  InspectorCaptureContext,
  InspectorProjection
} from '../../inspection/types'
import { createDevtoolsSessionId } from '../session-id'
import { getInspectionStateId } from '../state-id'
import type {
  DevtoolsPerformanceExtensionOptions,
  DevtoolsTransactionRecorder,
  FinishTransactionMeasurement,
  TransactionMeasurement,
  TransactionRecord
} from '../types'
import type { ActiveTransactionMeasurements } from './active-measurements'
import type { InstanceEntry } from './instance-entry'
import type { InstanceStore } from './instance-store'
import type { PerformanceEntryStore } from './performance-entries'
import {
  readTransactionProvenance,
  type InternalTransactionMeasurement
} from './transaction-measurement'
import { createTransactionRecord, readApplicationStatus } from './transaction-record'

const unsupportedHistoricalProjection = {
  kind: 'unsupported',
  reason: 'This inspector does not capture historical projections.'
} satisfies InspectionEvidence

function captureBeforeProjections(
  instance: InstanceEntry,
  internal: InternalTransactionMeasurement | undefined,
  { beforeState, transaction }: { beforeState: EditorState; transaction: Transaction }
): void {
  if (!internal) return
  for (const inspector of instance.inspectors) {
    const capture = inspector.captureBefore
    if (!capture) continue
    internal.beforeProjections.set(
      inspector.descriptor.id,
      serializeInspectorEvidence(
        () => capture({ state: beforeState, transaction, target: instance.target }),
        instance.capture.profile.budgets.projections
      )
    )
  }
}

function captureProjections(
  instance: InstanceEntry,
  internal: InternalTransactionMeasurement,
  result: FinishTransactionMeasurement
): InspectorProjection[] {
  const applicationStatus = readApplicationStatus(result.appliedTransactions)
  return instance.inspectors.map((inspector) => {
    const capture = inspector.capture
    if (!capture) {
      return {
        id: inspector.descriptor.id,
        version: inspector.descriptor.version,
        evidence: unsupportedHistoricalProjection
      }
    }
    const beforeProjection = internal.beforeProjections.get(inspector.descriptor.id)
    const context: InspectorCaptureContext = {
      beforeState: internal.beforeState,
      stateAfter: result.stateAfter,
      transaction: internal.transaction,
      appliedTransactions: result.appliedTransactions,
      dispatchId: internal.id,
      applicationStatus,
      target: instance.target
    }
    return {
      id: inspector.descriptor.id,
      version: inspector.descriptor.version,
      evidence: serializeInspectorEvidence(
        () => capture(beforeProjection ? { ...context, beforeProjection } : context),
        instance.capture.profile.budgets.projections
      )
    }
  })
}

function belongsToRegistration(
  instance: InstanceEntry | undefined,
  internal: InternalTransactionMeasurement
): instance is InstanceEntry {
  return (
    instance !== undefined &&
    instance.sessionId === internal.sessionId &&
    instance.target.generation === internal.generation
  )
}

function createFinishedTransactionRecord(
  instance: InstanceEntry,
  { internal, totalDuration }: { internal: InternalTransactionMeasurement; totalDuration: number },
  result: FinishTransactionMeasurement
): TransactionRecord {
  const projections = captureProjections(instance, internal, result)
  return createTransactionRecord({
    id: internal.id,
    instanceId: internal.instanceId,
    sessionId: internal.sessionId,
    timestamp: internal.startedAt,
    totalDuration,
    beforeState: internal.beforeState,
    stateAfter: result.stateAfter,
    rootTransaction: internal.transaction,
    appliedTransactions: result.appliedTransactions,
    phases: internal.phases,
    phaseTimings: internal.phaseTimings,
    timings: internal.timings,
    markers: internal.markers,
    measureName: internal.measureName,
    error: result.error,
    didThrow: Object.hasOwn(result, 'error'),
    captureError: result.captureError,
    inspection: {
      revision: instance.revision + 1,
      stateBeforeId: getInspectionStateId(internal.beforeState),
      stateAfterId: getInspectionStateId(result.stateAfter),
      parentDispatchId: internal.parentDispatchId,
      projections,
      provenance: readTransactionProvenance(internal, result.appliedTransactions)
    }
  })
}

/**
 * Records ProseMirror transactions and owns their notification batch boundary.
 *
 * The boundary lives here because this layer knows when a dispatch actually begins and finishes,
 * including nested dispatches. Store values remain readable immediately throughout recording,
 * while subscribers are notified once the outermost dispatch has a complete before/after snapshot
 * and all timing data. A panel hook cannot reconstruct this reliably: notifications may also be
 * consumed outside React, and nested dispatches finish inside-out.
 */
export function createTransactionRecorder({
  activeMeasurements,
  instanceStore,
  performanceEntries
}: {
  activeMeasurements: ActiveTransactionMeasurements
  instanceStore: InstanceStore
  performanceEntries: PerformanceEntryStore
}): DevtoolsTransactionRecorder {
  const pendingBatches = new WeakMap<TransactionMeasurement, () => void>()

  const resolveRecordingTarget = (
    instanceId: string,
    sessionId: string | undefined
  ): { instance: InstanceEntry | undefined; measurementSessionId: string } => {
    const registered = instanceStore.getEntry(instanceId)
    return {
      instance: !sessionId || registered?.sessionId === sessionId ? registered : undefined,
      measurementSessionId: sessionId ?? registered?.sessionId ?? createDevtoolsSessionId('orphan')
    }
  }

  const beginMeasurement = ({
    instanceId,
    transaction,
    beforeState,
    performanceMarks,
    performanceExtension,
    sessionId
  }: {
    instanceId: string
    transaction: Transaction
    beforeState: EditorState
    performanceMarks: boolean
    performanceExtension: boolean | DevtoolsPerformanceExtensionOptions | undefined
    sessionId: string | undefined
  }): TransactionMeasurement => {
    const { instance, measurementSessionId } = resolveRecordingTarget(instanceId, sessionId)
    const captureDetailed = instance?.capture.kind !== 'paused'
    const measurement = activeMeasurements.begin({
      instanceId,
      sessionId: measurementSessionId,
      id: instance?.nextDispatchId() ?? 0,
      generation: instance?.target.generation ?? null,
      instanceLabel: instance?.label ?? instanceId,
      transaction,
      beforeState,
      performanceMarks: performanceMarks && captureDetailed,
      captureDetailed,
      parentDispatchId: activeMeasurements.current(instanceId, sessionId)?.id ?? null,
      performanceExtension: captureDetailed ? performanceExtension : undefined
    })
    if (instance?.capture.kind === 'recording') {
      captureBeforeProjections(
        instance,
        activeMeasurements.current(instanceId, instance.sessionId),
        {
          beforeState,
          transaction
        }
      )
    }
    return measurement
  }

  return {
    beginTransaction(
      // oxlint-disable-next-line verify/prefer-options-object -- DevtoolsStore.beginTransaction is a public positional contract.
      instanceId,
      transaction,
      beforeState,
      performanceMarks = true,
      performanceExtension,
      sessionId
    ) {
      const endBatch = instanceStore.beginBatch()
      try {
        const measurement = beginMeasurement({
          instanceId,
          transaction,
          beforeState,
          performanceMarks,
          performanceExtension,
          sessionId
        })
        pendingBatches.set(measurement, endBatch)
        return measurement
      } catch (error) {
        endBatch()
        throw error
      }
    },
    recordPhase: activeMeasurements.recordPhase,
    finishTransaction(measurement, result) {
      const endBatch = pendingBatches.get(measurement)
      if (!endBatch)
        throw new Error('[prosemirror-inspector] No active batch for this measurement.')
      pendingBatches.delete(measurement)
      try {
        const finished = activeMeasurements.finish(measurement)
        const { internal } = finished
        const instance = instanceStore.getEntry(internal.instanceId)
        if (!belongsToRegistration(instance, internal)) {
          if (internal.measureName) globalThis.performance?.clearMeasures?.(internal.measureName)
          return null
        }
        if (!internal.captureDetailed) {
          instanceStore.recordGap(instance, {
            id: internal.id,
            beforeState: internal.beforeState,
            stateAfter: result.stateAfter
          })
          return null
        }
        const record = createFinishedTransactionRecord(instance, finished, result)
        performanceEntries.emit(record, internal)
        instanceStore.recordTransaction(instance, record, {
          sequence: internal.captureSequence,
          event: {
            instanceId: internal.instanceId,
            sessionId: internal.sessionId,
            record,
            transaction: internal.transaction,
            beforeState: internal.beforeState,
            stateAfter: result.stateAfter,
            appliedTransactions: result.appliedTransactions
          }
        })
        return record
      } finally {
        endBatch()
      }
    }
  }
}
