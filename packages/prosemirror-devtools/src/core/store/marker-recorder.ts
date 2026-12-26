import type { DevtoolsMarker, DevtoolsMarkerOptions, DevtoolsMarkerRecorder } from '../types'
import type { ActiveTransactionMeasurements } from './active-measurements'
import { monotonicNow } from './transaction-measurement'

function createMarker(
  label: string,
  options: DevtoolsMarkerOptions,
  timing: Pick<DevtoolsMarker, 'startOffset' | 'duration'>
): DevtoolsMarker {
  const marker: DevtoolsMarker = {
    label,
    category: options.category ?? null,
    tone: options.tone ?? 'neutral',
    ...timing
  }
  if (options.data !== undefined) marker.data = options.data
  return marker
}

export function createMarkerRecorder(
  activeMeasurements: ActiveTransactionMeasurements
): DevtoolsMarkerRecorder {
  return {
    addMarker(instanceId, label, options = {}) {
      const measurement = activeMeasurements.current(instanceId)
      if (!measurement?.captureDetailed) return false
      measurement.markers.push(
        createMarker(label, options, {
          startOffset: Math.max(0, monotonicNow() - measurement.clockStartedAt),
          duration: null
        })
      )
      return true
    },
    measureMarker(instanceId, label, run, options = {}) {
      const measurement = activeMeasurements.current(instanceId)
      if (!measurement?.captureDetailed) return run()
      const startedAt = monotonicNow()
      const marker = createMarker(label, options, {
        startOffset: Math.max(0, startedAt - measurement.clockStartedAt),
        duration: 0
      })
      measurement.markers.push(marker)
      try {
        return run()
      } finally {
        marker.duration = Math.max(0, monotonicNow() - startedAt)
      }
    }
  }
}
