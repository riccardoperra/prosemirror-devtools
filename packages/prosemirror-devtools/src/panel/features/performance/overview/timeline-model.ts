import { barY } from '@tanstack/charts/bar'
import { defineChart } from '@tanstack/charts/scene'
import { tooltip } from '@tanstack/charts/tooltip'
import { portal } from '@tanstack/charts/tooltip/portal'
import { scaleBand, scaleLinear } from 'd3-scale'

import type { TransactionRecord } from '../../../../core/types'
import { formatMs, formatDateTime } from '../../../formatters'
import { buildPerformanceSummary } from './metrics'
import {
  initializationRow,
  dispatchRows,
  initializationKey,
  type InitializationTimelineEntry,
  type DispatchBarDatum
} from './timeline-bars'
import {
  chartMargin,
  dispatchWindowSize,
  minimumVisibleDurationMs,
  resolveDispatchWindow,
  resolveDispatchTimelineScale,
  resolveAdaptiveDetailThreshold,
  createDispatchDurationScale,
  type DispatchTimelineScale
} from './timeline-scale'
const dispatchSlotWidth = 26
function formatBudgetMs(duration: number): string {
  if (duration >= 10) return duration.toFixed(1)
  if (duration >= 0.01) return duration.toFixed(2)
  if (duration >= 0.001) return duration.toFixed(3)
  return duration.toPrecision(2)
}

function formatAxisDuration(value: number): string {
  if (value === 0) return '0'
  if (value < 0.1) return value.toFixed(2)
  return value < 10 ? value.toFixed(1) : String(Math.round(value))
}

function timelineDomain(
  records: readonly TransactionRecord[],
  hasInitialization: boolean
): string[] {
  const emptySlotCount = Math.max(0, dispatchWindowSize - records.length)
  const domain = [
    ...records.map((record) => String(record.id)),
    ...Array.from({ length: emptySlotCount }, (_, index) => `empty:${index}`)
  ]
  if (hasInitialization) domain.unshift(initializationKey)
  return domain
}

function durationAxisTicks(maximum: number, detailThresholdMs: number): number[] {
  const ticks = scaleLinear().domain([0, maximum]).ticks(3)
  if (detailThresholdMs > 0) ticks.push(detailThresholdMs)
  return [...new Set([0, ...ticks])]
    .filter((value) => value <= maximum)
    .sort((left, right) => left - right)
}

export interface DispatchTimelineProps {
  records: readonly TransactionRecord[]
  initialization: InitializationTimelineEntry | null
  dispatchCount: number
  selectedId: number
  onSelect: (id: number) => void
  detailThresholdMs: number | undefined
  frameBudgetMs: number
}

function timelineChart(rows: DispatchBarDatum[], domain: string[], scale: DispatchTimelineScale) {
  const mark = barY(rows, {
    x: 'timelineKey',
    y1: 'y1',
    y2: 'y2',
    key: 'key',
    fill: (datum) => datum.fill,
    inset: 0,
    radius: 0
  })
  return defineChart({
    marks: [mark] as const,
    scales: {
      x: {
        scale: scaleBand<string>().domain(domain).paddingInner(0.08).paddingOuter(0.03),
        axis: {
          line: true,
          ticks: false,
          tickLabels: false
        }
      },
      y: {
        scale: createDispatchDurationScale(scale.maximum, scale.detailThresholdMs),
        grid: false,
        axis: {
          line: true,
          ticks: {
            values: durationAxisTicks(scale.maximum, scale.detailThresholdMs),
            size: 0,
            padding: 4,
            format: formatAxisDuration
          },
          tickLabels: { fontSize: 8, thin: false },
          label: { text: 'Time (ms)', offset: 30 }
        }
      }
    },
    margin: chartMargin,
    animate: false,
    keyboard: true,
    tooltip: {
      use: tooltip,
      portal,
      anchor: 'pointer',
      placement: ['right', 'left', 'top', 'bottom'],
      content(points) {
        const datum = points[0]?.datum
        if (!datum) return { rows: [] }
        if (datum.kind === 'initialization' && datum.initialization) {
          const metadata = datum.initialization
          return {
            title: 'Editor initialization',
            color: datum.fill,
            rows: [
              {
                label: 'Instance',
                value: metadata.instanceLabel + ' (' + metadata.instanceId + ')',
                color: datum.fill
              },
              { label: 'Measured hooks', value: formatMs(metadata.duration) },
              { label: 'state.init', value: formatMs(metadata.stateInitDuration) },
              { label: 'view.create', value: formatMs(metadata.viewCreateDuration) },
              { label: 'Hook calls', value: String(metadata.hookCount) },
              { label: 'Plugins', value: String(metadata.pluginCount) },
              {
                label: 'Registered',
                value: formatDateTime(metadata.registeredAt)
              }
            ]
          }
        }
        return {
          title: 'Dispatch #' + datum.dispatchId,
          color: datum.fill,
          rows: [
            { label: 'Segment', value: datum.phase, color: datum.fill },
            {
              label: 'Segment duration',
              value: datum.belowResolution
                ? 'Below timer resolution'
                : datum.duration.toFixed(2) + ' ms'
            },
            {
              label: 'Full dispatch',
              value:
                datum.totalDuration === 0
                  ? 'Below timer resolution'
                  : datum.totalDuration.toFixed(2) + ' ms'
            }
          ]
        }
      }
    }
  })
}
export function buildTimelineModel(input: DispatchTimelineProps, windowStartId: number | null) {
  const summary = buildPerformanceSummary(input.records)
  const window = resolveDispatchWindow(input.records, windowStartId, input.selectedId)
  const durations = window.visible.map((record) => record.totalDuration)
  if (input.initialization)
    durations.unshift(Math.max(input.initialization.duration, minimumVisibleDurationMs))
  const adaptiveDetail = resolveAdaptiveDetailThreshold(durations, input.frameBudgetMs)
  const fixedDetailThresholdMs =
    input.detailThresholdMs !== undefined &&
    Number.isFinite(input.detailThresholdMs) &&
    input.detailThresholdMs >= 0
      ? input.detailThresholdMs
      : null
  const requestedDetailThresholdMs = fixedDetailThresholdMs ?? adaptiveDetail.thresholdMs
  const measuredMaximum = Math.max(0, ...durations)
  const scale = resolveDispatchTimelineScale(
    measuredMaximum,
    input.frameBudgetMs,
    requestedDetailThresholdMs
  )
  const rows = dispatchRows(window.visible, input.selectedId, scale)
  if (input.initialization) rows.unshift(initializationRow(input.initialization))
  const domain = timelineDomain(window.visible, input.initialization !== null)
  const definition = timelineChart(rows, domain, scale)
  const slotCount = dispatchWindowSize + (input.initialization ? 1 : 0)
  const initialWidth = slotCount * dispatchSlotWidth + chartMargin.left + chartMargin.right
  const budgetTime = 'Frame budget: ' + formatBudgetMs(scale.frameBudgetMs) + ' ms'
  const budgetRate = ' (' + scale.frameRate + ' FPS target)'
  const scaleDescription =
    scale.detailThresholdMs > 0
      ? 'Durations from zero to ' +
        formatBudgetMs(scale.detailThresholdMs) +
        ' milliseconds are expanded for visibility while tooltips retain exact values. ' +
        (fixedDetailThresholdMs === null
          ? 'The threshold is four times the ' +
            formatBudgetMs(adaptiveDetail.shortAverageMs) +
            ' millisecond average of the fastest visible 20 percent.'
          : 'The threshold is configured explicitly.')
      : 'The Y axis uses a linear scale.'

  return {
    adaptiveDetail,
    budgetTime,
    budgetRate,
    definition,
    fixedDetailThresholdMs,
    hasNext: window.selectedIndex >= 0 && window.selectedIndex < input.records.length - 1,
    hasPrevious: window.selectedIndex > 0,
    initialWidth,
    scale,
    scaleDescription,
    selectionLabel: Math.max(0, window.selectedIndex + 1) + ' / ' + input.records.length,
    slotCount,
    summary,
    window
  }
}
