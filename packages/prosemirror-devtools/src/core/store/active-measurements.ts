import type { EditorState, Transaction } from 'prosemirror-state'

import type { DevtoolsPerformanceExtensionOptions, TransactionMeasurement } from '../types'
import {
  createTransactionMeasurement,
  finishTransactionClock,
  type InternalTransactionMeasurement
} from './transaction-measurement'

export interface ActiveTransactionMeasurements {
  begin(options: {
    instanceId: string
    sessionId: string
    id: number
    generation: number | null
    instanceLabel: string
    transaction: Transaction
    beforeState: EditorState
    performanceMarks: boolean
    performanceExtension?: boolean | DevtoolsPerformanceExtensionOptions | undefined
    captureDetailed?: boolean
    parentDispatchId?: number | null
  }): TransactionMeasurement
  finish(measurement: TransactionMeasurement): {
    internal: InternalTransactionMeasurement
    totalDuration: number
  }
  recordPhase(
    measurement: TransactionMeasurement,
    phase: 'apply' | 'viewUpdate' | 'customDispatch',
    duration: number,
    startedAt?: number
  ): void
  current(instanceId: string, sessionId?: string): InternalTransactionMeasurement | undefined
  clearInstance(instanceId: string): void
  clearSession(instanceId: string, sessionId: string): void
}

/** Tracks synchronous dispatch measurements that have started but not finished. */
export function createActiveTransactionMeasurements(): ActiveTransactionMeasurements {
  const nestedDispatchStackByInstance = new Map<string, InternalTransactionMeasurement[]>()
  let beginOrder = 0

  const current = (
    instanceId: string,
    sessionId?: string
  ): InternalTransactionMeasurement | undefined => {
    const active = nestedDispatchStackByInstance.get(instanceId)
    if (!active) return undefined
    if (!sessionId) return active.at(-1)

    for (let index = active.length - 1; index >= 0; index -= 1) {
      const measurement = active[index]
      if (measurement?.sessionId === sessionId) return measurement
    }
    return undefined
  }

  return {
    begin(options) {
      const measurement = createTransactionMeasurement({
        ...options,
        captureSequence: ++beginOrder
      })
      const active = nestedDispatchStackByInstance.get(options.instanceId) ?? []
      active.push(measurement)
      nestedDispatchStackByInstance.set(options.instanceId, active)
      return measurement
    },
    finish(measurement) {
      const internal = measurement as InternalTransactionMeasurement
      const active = nestedDispatchStackByInstance.get(internal.instanceId)
      if (active) {
        const index = active.lastIndexOf(internal)
        if (index >= 0) active.splice(index, 1)
        if (active.length === 0) nestedDispatchStackByInstance.delete(internal.instanceId)
      }
      return { internal, totalDuration: finishTransactionClock(internal) }
    },
    // oxlint-disable-next-line verify/prefer-options-object -- DevtoolsStore.recordPhase is a public positional contract.
    recordPhase(measurement, phase, duration, startedAt) {
      const internal = measurement as InternalTransactionMeasurement
      if (!internal.captureDetailed) return
      const safeDuration = Math.max(0, duration)
      internal.phases[phase] = (internal.phases[phase] ?? 0) + safeDuration
      if (typeof startedAt !== 'number') return
      internal.phaseTimings.push({
        phase,
        startOffset: Math.max(0, startedAt - internal.clockStartedAt),
        duration: safeDuration
      })
    },
    current,
    clearInstance(instanceId) {
      nestedDispatchStackByInstance.delete(instanceId)
    },
    clearSession(instanceId, sessionId) {
      const active = nestedDispatchStackByInstance.get(instanceId)
      if (!active) return
      const remaining = active.filter((measurement) => measurement.sessionId !== sessionId)
      if (remaining.length > 0) {
        nestedDispatchStackByInstance.set(instanceId, remaining)
      } else {
        nestedDispatchStackByInstance.delete(instanceId)
      }
    }
  }
}
