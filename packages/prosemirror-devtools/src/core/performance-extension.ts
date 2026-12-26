import { findCustomCodeTimings } from '../performance/phase-timings'
import type {
  DispatchPhaseTiming,
  DevtoolsMarker,
  DevtoolsMarkerTone,
  DevtoolsPerformanceExtensionOptions,
  PluginHook,
  PluginTiming,
  TransactionRecord
} from './types'

export { findCustomCodeTimings } from '../performance/phase-timings'

type DevToolsColor =
  | 'primary'
  | 'primary-light'
  | 'primary-dark'
  | 'secondary'
  | 'secondary-light'
  | 'secondary-dark'
  | 'tertiary'
  | 'tertiary-light'
  | 'tertiary-dark'
  | 'error'

export interface ResolvedPerformanceExtensionOptions {
  trackGroup: string
  dispatches: boolean
  phases: boolean
  customCode: boolean
  customCodeThresholdMs: number
  pluginHooks: boolean
  grouping: 'dispatch' | 'phase' | 'plugin'
  pluginHookThresholdMs: number
  markers: boolean
  timelineMarkers: boolean
}

export type PerformancePhaseTiming = DispatchPhaseTiming

export interface PerformanceExtensionEntryReference {
  name: string
  type: 'mark' | 'measure'
}

export function resolvePerformanceExtensionOptions(
  options: boolean | DevtoolsPerformanceExtensionOptions | undefined,
  instanceLabel: string
): ResolvedPerformanceExtensionOptions | null {
  if (!options) return null
  const configured = options === true ? {} : options
  return {
    trackGroup: configured.trackGroup?.trim() || `ProseMirror Inspector · ${instanceLabel}`,
    dispatches: configured.dispatches ?? true,
    phases: configured.phases ?? true,
    customCode: configured.customCode ?? true,
    customCodeThresholdMs: Math.max(0, configured.customCodeThresholdMs ?? 0),
    pluginHooks: configured.pluginHooks ?? true,
    grouping: configured.grouping ?? 'dispatch',
    pluginHookThresholdMs: Math.max(0, configured.pluginHookThresholdMs ?? 0),
    markers: configured.markers ?? true,
    timelineMarkers: configured.timelineMarkers ?? true
  }
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  let output: string
  try {
    output = JSON.stringify(value) ?? String(value)
  } catch {
    try {
      output = String(value)
    } catch {
      output = '[unprintable]'
    }
  }
  return output.length > 500 ? `${output.slice(0, 497)}…` : output
}

function markerProperties(marker: DevtoolsMarker, record: TransactionRecord): [string, string][] {
  const properties: [string, string][] = [
    ['Editor', record.instanceId],
    ['Session', record.sessionId],
    ['Dispatch', `#${record.id}`]
  ]
  if (marker.category) properties.push(['Category', marker.category])
  if (marker.data !== undefined) {
    if (marker.data && typeof marker.data === 'object' && !Array.isArray(marker.data)) {
      for (const [key, value] of Object.entries(marker.data)) properties.push([key, text(value)])
    } else {
      properties.push(['Data', text(marker.data)])
    }
  }
  return properties
}

function toneColor(tone: DevtoolsMarkerTone): DevToolsColor {
  switch (tone) {
    case 'danger':
      return 'error'
    case 'warning':
      return 'tertiary-dark'
    case 'success':
      return 'secondary'
    case 'info':
      return 'primary-light'
    default:
      return 'primary'
  }
}

function hookColor(hook: PluginHook): DevToolsColor {
  if (hook.startsWith('view.') || hook.startsWith('props.') || hook.startsWith('nodeView.')) {
    return 'secondary-light'
  }
  if (hook === 'filterTransaction' || hook === 'appendTransaction') return 'tertiary-light'
  return 'primary-light'
}

function phaseTrack(phase: PerformancePhaseTiming['phase']): string {
  switch (phase) {
    case 'apply':
      return 'State apply'
    case 'viewUpdate':
      return 'View update'
    case 'customDispatch':
      return 'Dispatches'
  }
}

function hookTrack(hook: PluginHook): string {
  return hook === 'state.init' ||
    hook === 'state.apply' ||
    hook === 'filterTransaction' ||
    hook === 'appendTransaction'
    ? 'State apply'
    : 'View update'
}

type TrackEntry = {
  track: string
  color: DevToolsColor
  properties: [string, string][]
  tooltipText: string
}

type EntryTiming = { startOffset: number; duration: number }

function trackDetail(trackGroup: string, { track, color, properties, tooltipText }: TrackEntry) {
  return {
    devtools: {
      dataType: 'track-entry',
      track,
      trackGroup,
      color,
      properties,
      tooltipText
    }
  }
}

function markerDetail(
  color: DevToolsColor,
  properties: [string, string][],
  tooltipText: string
): unknown {
  return {
    devtools: {
      dataType: 'marker',
      color,
      properties,
      tooltipText
    }
  }
}

class PerformanceEntryWriter {
  readonly references: PerformanceExtensionEntryReference[] = []
  readonly record: TransactionRecord
  readonly options: ResolvedPerformanceExtensionOptions
  readonly suffix: string
  readonly #performance: Performance
  readonly #clockStartedAt: number

  constructor({
    performance,
    record,
    clockStartedAt,
    options
  }: {
    performance: Performance
    record: TransactionRecord
    clockStartedAt: number
    options: ResolvedPerformanceExtensionOptions
  }) {
    this.record = record
    this.options = options
    this.suffix = `${record.instanceId} #${record.id} [${record.sessionId}]`
    this.#performance = performance
    this.#clockStartedAt = clockStartedAt
  }

  tryMeasureTrack(name: string, timing: EntryTiming, entry: TrackEntry): void {
    try {
      this.#performance.measure(name, {
        start: this.#clockStartedAt + timing.startOffset,
        duration: Math.max(0, timing.duration),
        detail: trackDetail(this.options.trackGroup, entry)
      })
      this.references.push({ name, type: 'measure' })
    } catch {
      return
    }
  }

  tryMarkTimeline(name: string, startOffset: number, detail: unknown): void {
    try {
      this.#performance.mark(name, { startTime: this.#clockStartedAt + startOffset, detail })
      this.references.push({ name, type: 'mark' })
    } catch {
      return
    }
  }
}

function dispatchColor(record: TransactionRecord, dispatcher: 'default' | 'custom'): DevToolsColor {
  if (record.error) return 'error'
  return dispatcher === 'custom' ? 'tertiary' : 'primary'
}

function emitDispatchEntry(writer: PerformanceEntryWriter): void {
  const { record } = writer
  const customDuration = record.customDispatchDuration
  const dispatcher = typeof customDuration === 'number' ? 'custom' : 'default'
  const properties: [string, string][] = [
    ['Editor', record.instanceId],
    ['Session', record.sessionId],
    ['Dispatcher', dispatcher],
    ['Status', record.applicationStatus],
    ['Steps', String(record.stepCount)],
    ['Applied transactions', String(record.appliedTransactionCount ?? 'unknown')],
    ['Appended transactions', String(record.appendedTransactionCount ?? 'unknown')],
    ['Duration', `${record.totalDuration.toFixed(2)} ms`]
  ]
  if (typeof customDuration === 'number') {
    properties.push(['Custom callback duration', `${customDuration.toFixed(2)} ms`])
  }
  writer.tryMeasureTrack(
    `Dispatch #${record.id} · ${record.instanceId} · ${record.sessionId}`,
    { startOffset: 0, duration: record.totalDuration },
    {
      track: 'Dispatches',
      color: dispatchColor(record, dispatcher),
      properties,
      tooltipText: `Dispatch #${record.id} · ${dispatcher} · ${record.totalDuration.toFixed(2)} ms`
    }
  )
}

function emitPhaseEntries(
  writer: PerformanceEntryWriter,
  phaseTimings: readonly PerformancePhaseTiming[]
): void {
  const { record, options, suffix } = writer
  for (const [index, timing] of phaseTimings.entries()) {
    if (timing.phase === 'customDispatch') continue
    const track = phaseTrack(timing.phase)
    writer.tryMeasureTrack(`${track} · ${suffix} · ${index + 1}`, timing, {
      track: options.grouping === 'dispatch' ? 'Dispatches' : track,
      color: timing.phase === 'apply' ? 'primary-dark' : 'secondary-dark',
      properties: [
        ['Editor', record.instanceId],
        ['Dispatch', `#${record.id}`],
        ['Phase', track],
        ['Duration', `${timing.duration.toFixed(2)} ms`]
      ],
      tooltipText: `${track} · ${timing.duration.toFixed(2)} ms`
    })
  }
}

function emitCustomCodeEntries(
  writer: PerformanceEntryWriter,
  phaseTimings: readonly PerformancePhaseTiming[]
): void {
  const { record, options, suffix } = writer
  const customCodeTimings = findCustomCodeTimings(phaseTimings).filter(
    (timing) => timing.duration >= options.customCodeThresholdMs
  )
  for (const [index, timing] of customCodeTimings.entries()) {
    const endOffset = timing.startOffset + timing.duration
    writer.tryMeasureTrack(`Custom code · ${suffix} · ${index + 1}`, timing, {
      track: options.grouping === 'dispatch' ? 'Dispatches' : 'Custom code',
      color: 'tertiary-light',
      properties: [
        ['Editor', record.instanceId],
        ['Dispatch', `#${record.id}`],
        ['Start offset', `${timing.startOffset.toFixed(2)} ms`],
        ['End offset', `${endOffset.toFixed(2)} ms`],
        ['Duration', `${timing.duration.toFixed(2)} ms`],
        ['Attribution', 'Outside observed state apply and view update']
      ],
      tooltipText: `Custom code · ${timing.duration.toFixed(2)} ms`
    })
  }
}

function pluginHookTrack(
  grouping: ResolvedPerformanceExtensionOptions['grouping'],
  timing: PluginTiming
): string {
  if (grouping === 'dispatch') return 'Dispatches'
  return grouping === 'plugin' ? `Plugin · ${timing.pluginLabel}` : hookTrack(timing.hook)
}

function emitPluginHookEntries(writer: PerformanceEntryWriter): void {
  const { record, options, suffix } = writer
  for (const [index, timing] of record.timings.entries()) {
    if (timing.duration < options.pluginHookThresholdMs) continue
    writer.tryMeasureTrack(
      `${timing.pluginLabel} · ${timing.hook} · ${suffix} · ${index + 1}`,
      timing,
      {
        track: pluginHookTrack(options.grouping, timing),
        color: hookColor(timing.hook),
        properties: [
          ['Plugin key', timing.pluginKey],
          ['Hook', timing.hook],
          ['Dispatch', `#${record.id}`],
          ['Duration', `${timing.duration.toFixed(2)} ms`]
        ],
        tooltipText: `${timing.hook} · ${timing.duration.toFixed(2)} ms`
      }
    )
  }
}

function emitMarkerEntry(
  writer: PerformanceEntryWriter,
  marker: DevtoolsMarker,
  index: number
): void {
  const { record, options, suffix } = writer
  const name = `${marker.label} · ${suffix} · ${index + 1}`
  const properties = markerProperties(marker, record)
  const color = toneColor(marker.tone)
  const duration = marker.duration
  if (typeof duration === 'number') {
    const tooltipText = `${marker.label} · ${duration.toFixed(2)} ms`
    writer.tryMeasureTrack(
      name,
      { startOffset: marker.startOffset, duration },
      { track: 'Markers', color, properties, tooltipText }
    )
    return
  }
  const tooltipText = marker.label
  writer.tryMeasureTrack(
    `${name} · track`,
    { startOffset: marker.startOffset, duration: 0 },
    { track: 'Markers', color, properties, tooltipText }
  )
  if (options.timelineMarkers) {
    writer.tryMarkTimeline(name, marker.startOffset, markerDetail(color, properties, tooltipText))
  }
}

/** Emit Chrome DevTools Performance extension entries without affecting editor execution. */
export function emitPerformanceExtensionEntries(
  record: TransactionRecord,
  {
    clockStartedAt,
    options,
    phaseTimings
  }: {
    clockStartedAt: number
    options: ResolvedPerformanceExtensionOptions | null
    phaseTimings: readonly PerformancePhaseTiming[]
  }
): PerformanceExtensionEntryReference[] {
  if (!options) return []
  const performance = globalThis.performance
  if (
    !performance ||
    typeof performance.mark !== 'function' ||
    typeof performance.measure !== 'function'
  ) {
    return []
  }
  const writer = new PerformanceEntryWriter({ performance, record, clockStartedAt, options })
  if (options.dispatches) emitDispatchEntry(writer)
  if (options.phases) emitPhaseEntries(writer, phaseTimings)
  if (options.customCode) emitCustomCodeEntries(writer, phaseTimings)
  if (options.pluginHooks) emitPluginHookEntries(writer)
  if (options.markers) {
    for (const [index, marker] of (record.markers ?? []).entries()) {
      emitMarkerEntry(writer, marker, index)
    }
  }
  return writer.references
}

export function clearPerformanceExtensionEntries(
  references: readonly PerformanceExtensionEntryReference[]
): void {
  for (const reference of references) {
    if (reference.type === 'mark') {
      globalThis.performance?.clearMarks?.(reference.name)
    } else {
      globalThis.performance?.clearMeasures?.(reference.name)
    }
  }
}
