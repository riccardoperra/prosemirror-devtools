import { describeInspectionError } from '../../inspection/serialization'
import type { DevtoolsPluginTimingRecorder, PluginHook, TransactionProvenance } from '../types'
import type { ActiveTransactionMeasurements } from './active-measurements'
import type { InstanceEntry } from './instance-entry'
import { recordPluginTiming, type PluginTimingAggregates } from './plugin-timings'
import { monotonicNow, referenceMeasuredTransaction } from './transaction-measurement'

export interface PluginTimingRecorder extends DevtoolsPluginTimingRecorder {
  consumeStartupTimings(instanceId: string, sessionId: string): PluginTimingAggregates
  clearStartupTimings(instanceId: string, sessionId: string): void
}

function isStartupHook(hook: PluginHook): boolean {
  return hook === 'state.init' || hook === 'view.create'
}

function appendOutcome(
  observation: Parameters<DevtoolsPluginTimingRecorder['observeAppend']>[0]
): TransactionProvenance['appends'][number]['outcome'] {
  if (observation.didThrow) return 'error'
  return observation.appended ? 'returned' : 'none'
}

function mergeAggregates(
  sources: readonly (PluginTimingAggregates | undefined)[]
): PluginTimingAggregates {
  const merged: PluginTimingAggregates = new Map()
  for (const source of sources) {
    if (!source) continue
    for (const [key, value] of source) {
      const existing = merged.get(key)
      merged.set(
        key,
        existing
          ? {
              ...existing,
              pluginLabel: value.pluginLabel,
              count: existing.count + value.count,
              total: existing.total + value.total,
              max: Math.max(existing.max, value.max),
              last: value.last
            }
          : { ...value }
      )
    }
  }
  return merged
}

export function createPluginTimingRecorder({
  activeMeasurements,
  getInstance,
  onTimingRecorded
}: {
  activeMeasurements: ActiveTransactionMeasurements
  getInstance(instanceId: string): InstanceEntry | undefined
  onTimingRecorded(instance: InstanceEntry): void
}): PluginTimingRecorder {
  const timingsBeforeRegistration = new Map<
    string,
    Map<string | undefined, PluginTimingAggregates>
  >()

  const clearStartupTimings = (instanceId: string, sessionId: string): void => {
    const timingsBySession = timingsBeforeRegistration.get(instanceId)
    if (!timingsBySession) return
    timingsBySession.delete(sessionId)
    if (timingsBySession.size === 0) timingsBeforeRegistration.delete(instanceId)
  }

  const startupAggregates = (
    instanceId: string,
    sessionId: string | undefined
  ): PluginTimingAggregates => {
    const timingsBySession = timingsBeforeRegistration.get(instanceId) ?? new Map()
    const aggregates = timingsBySession.get(sessionId) ?? new Map()
    timingsBySession.set(sessionId, aggregates)
    timingsBeforeRegistration.set(instanceId, timingsBySession)
    return aggregates
  }

  const recordHookTiming = ({
    instanceId,
    sessionId,
    originalInstance,
    startedAt,
    pluginKey,
    pluginLabel,
    hook
  }: {
    instanceId: string
    sessionId: string | undefined
    originalInstance: InstanceEntry | undefined
    startedAt: number
    pluginKey: string
    pluginLabel: string
    hook: PluginHook
  }): void => {
    const duration = Math.max(0, monotonicNow() - startedAt)
    const registered = getInstance(instanceId)
    if (registered !== originalInstance) return
    const instance = !sessionId || registered?.sessionId === sessionId ? registered : undefined
    let aggregates: PluginTimingAggregates
    if (instance) {
      if (instance.capture.kind === 'paused') return
      aggregates = instance.pluginTimings
    } else if (!registered && isStartupHook(hook)) {
      aggregates = startupAggregates(instanceId, sessionId)
    } else {
      return
    }
    recordPluginTiming(aggregates, { pluginKey, pluginLabel, hook, duration })

    const measurement = activeMeasurements.current(instanceId, sessionId)
    if (measurement) {
      measurement.timings.push({
        pluginKey,
        pluginLabel,
        hook,
        duration,
        startOffset: Math.max(0, startedAt - measurement.clockStartedAt)
      })
    } else if (instance) {
      onTimingRecorded(instance)
    }
  }

  return {
    observeFilter(observation) {
      const measurement = activeMeasurements.current(observation.instanceId, observation.sessionId)
      if (!measurement?.captureDetailed) return
      measurement.filters.push({
        transactionId: referenceMeasuredTransaction(measurement, observation.transaction),
        pluginKey: observation.pluginKey,
        pluginLabel: observation.pluginLabel,
        outcome: observation.outcome,
        error: observation.outcome === 'error' ? describeInspectionError(observation.error) : null
      })
    },
    observeAppend(observation) {
      const measurement = activeMeasurements.current(observation.instanceId, observation.sessionId)
      if (!measurement?.captureDetailed) return
      measurement.appends.push({
        pluginKey: observation.pluginKey,
        pluginLabel: observation.pluginLabel,
        inputTransactionIds: observation.transactions.map((transaction) =>
          referenceMeasuredTransaction(measurement, transaction)
        ),
        outputTransactionId: observation.appended
          ? referenceMeasuredTransaction(measurement, observation.appended)
          : null,
        outcome: appendOutcome(observation),
        error: observation.didThrow ? describeInspectionError(observation.error) : null
      })
    },
    // oxlint-disable-next-line verify/prefer-options-object -- DevtoolsStore.measurePluginHook is a public positional contract.
    measurePluginHook(instanceId, pluginKey, pluginLabel, hook, run, sessionId) {
      const originalInstance = getInstance(instanceId)
      const currentMeasurement = activeMeasurements.current(instanceId, sessionId)
      if (currentMeasurement && !currentMeasurement.captureDetailed) return run()
      const startedAt = monotonicNow()
      try {
        return run()
      } finally {
        recordHookTiming({
          instanceId,
          sessionId,
          originalInstance,
          startedAt,
          pluginKey,
          pluginLabel,
          hook
        })
      }
    },
    consumeStartupTimings(instanceId, sessionId) {
      const timingsBySession = timingsBeforeRegistration.get(instanceId)
      const timings = mergeAggregates([
        timingsBySession?.get(undefined),
        timingsBySession?.get(sessionId)
      ])
      timingsBySession?.delete(undefined)
      timingsBySession?.delete(sessionId)
      if (timingsBySession?.size === 0) timingsBeforeRegistration.delete(instanceId)
      return timings
    },
    clearStartupTimings
  }
}
