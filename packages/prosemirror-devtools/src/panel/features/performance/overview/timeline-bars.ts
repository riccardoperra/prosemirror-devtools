import type { RegisteredProseMirrorInstance, TransactionRecord } from '../../../../core/types'
import { buildDispatchPhaseBreakdown } from '../../../../performance/phase-timings'
import {
  createDispatchDurationScale,
  plotHeight,
  minimumPositiveBarHeight,
  minimumVisibleDurationMs,
  type DispatchTimelineScale
} from './timeline-scale'
export type DispatchBarDatum = {
  key: string
  timelineKey: string
  kind: 'initialization' | 'dispatch'
  dispatchId: number | null
  phase:
    | 'Initialization'
    | 'State apply'
    | 'View update'
    | 'Custom code'
    | 'Other sync work'
    | 'Below timer resolution'
  duration: number
  totalDuration: number
  belowResolution: boolean
  y1: number
  y2: number
  fill: string
  initialization: InitializationTimelineEntry | null
}

export const phaseColors: Record<DispatchBarDatum['phase'], string> = {
  Initialization: 'var(--prosemirror-devtools-warning)',
  'State apply': 'var(--prosemirror-devtools-accent)',
  'View update': 'var(--prosemirror-devtools-success)',
  'Custom code': 'var(--prosemirror-devtools-info)',
  'Other sync work': 'var(--prosemirror-devtools-border-strong)',
  'Below timer resolution': 'var(--prosemirror-devtools-text-muted)'
}
const minimumPhaseSegmentHeight = 3
export const initializationKey = 'initialization'

export interface InitializationTimelineEntry {
  instanceId: string
  instanceLabel: string
  registeredAt: number
  duration: number
  stateInitDuration: number
  viewCreateDuration: number
  pluginCount: number
  hookCount: number
}
export function buildInitializationTimelineEntry(
  instance: Pick<RegisteredProseMirrorInstance, 'id' | 'label' | 'registeredAt' | 'pluginTimings'>
): InitializationTimelineEntry | null {
  let stateInitDuration = 0
  let viewCreateDuration = 0
  let hookCount = 0
  const pluginKeys = new Set<string>()

  for (const timing of instance.pluginTimings) {
    if (timing.hook === 'state.init') {
      stateInitDuration += timing.total
    } else if (timing.hook === 'view.create') {
      viewCreateDuration += timing.total
    } else {
      continue
    }
    hookCount += timing.count
    pluginKeys.add(timing.pluginKey)
  }

  if (hookCount === 0) return null
  return {
    instanceId: instance.id,
    instanceLabel: instance.label,
    registeredAt: instance.registeredAt,
    duration: stateInitDuration + viewCreateDuration,
    stateInitDuration,
    viewCreateDuration,
    pluginCount: pluginKeys.size,
    hookCount
  }
}

export function dispatchRows(
  records: readonly TransactionRecord[],
  selectedId: number,
  { maximum, detailThresholdMs }: DispatchTimelineScale
): DispatchBarDatum[] {
  const rows: DispatchBarDatum[] = []
  const durationScale = createDispatchDurationScale(maximum, detailThresholdMs).range([
    0,
    plotHeight
  ])
  for (const record of records) {
    const breakdown = buildDispatchPhaseBreakdown(record)
    const observed = new Set(record.phaseTimings.map(({ phase }) => phase))
    let phases: Array<{
      phase: DispatchBarDatum['phase']
      duration: number
      observed: boolean
    }> = [
      {
        phase: 'State apply',
        duration: breakdown.applyDuration,
        observed: observed.has('apply')
      },
      {
        phase: 'View update',
        duration: breakdown.viewUpdateDuration,
        observed: observed.has('viewUpdate')
      },
      {
        phase: 'Custom code',
        duration: breakdown.customCodeDuration,
        observed: breakdown.customCodeDuration > 0
      },
      {
        phase: 'Other sync work',
        duration: breakdown.otherDuration,
        observed: breakdown.otherDuration > 0
      }
    ]
    phases = phases.filter(({ duration, observed: wasObserved }) => duration > 0 || wasObserved)
    if (phases.length === 0) {
      phases = [{ phase: 'Below timer resolution', duration: 0, observed: true }]
    }

    const phaseTotal = phases.reduce((total, { duration }) => total + duration, 0)
    const paintedTotal = Math.max(
      durationScale(record.totalDuration),
      minimumPositiveBarHeight,
      phases.length * minimumPhaseSegmentHeight
    )
    const distributableHeight = Math.max(
      0,
      paintedTotal - phases.length * minimumPhaseSegmentHeight
    )
    let paintedCursor = 0
    for (const { phase, duration } of phases) {
      const y1 = durationScale.invert(paintedCursor)
      paintedCursor +=
        phaseTotal > 0
          ? minimumPhaseSegmentHeight + (duration / phaseTotal) * distributableHeight
          : paintedTotal / phases.length
      rows.push({
        key: `${record.id}:${phase}`,
        timelineKey: String(record.id),
        kind: 'dispatch',
        dispatchId: record.id,
        phase,
        duration,
        totalDuration: record.totalDuration,
        belowResolution: duration === 0,
        y1,
        y2: durationScale.invert(paintedCursor),
        fill:
          record.id === selectedId
            ? phaseColors[phase]
            : `color-mix(in srgb, ${phaseColors[phase]} 72%, transparent)`,
        initialization: null
      })
    }
  }
  return rows
}

export function initializationRow(initialization: InitializationTimelineEntry): DispatchBarDatum {
  return {
    key: initializationKey,
    timelineKey: initializationKey,
    kind: 'initialization',
    dispatchId: null,
    phase: 'Initialization',
    duration: initialization.duration,
    totalDuration: initialization.duration,
    belowResolution: false,
    y1: 0,
    y2: Math.max(initialization.duration, minimumVisibleDurationMs),
    fill: phaseColors.Initialization,
    initialization
  }
}
