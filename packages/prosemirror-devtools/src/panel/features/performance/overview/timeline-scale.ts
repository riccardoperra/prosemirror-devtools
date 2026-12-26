import { scaleLinear, type ScaleLinear } from 'd3-scale'

import type { TransactionRecord } from '../../../../core/types'
import { DEFAULT_PERFORMANCE_FRAME_BUDGET_MS } from '../../../panel.constants'

export const chartHeight = 174
export const chartMargin = { top: 26, right: 12, bottom: 12, left: 34 } as const
export const plotHeight = chartHeight - chartMargin.top - chartMargin.bottom
const domainHeadroom = 1.15
const detailZoneHeight = 42
export const minimumPositiveBarHeight = 6
const adaptiveDetailSampleRatio = 0.2
const adaptiveDetailMultiplier = 4
const adaptiveDetailBudgetFraction = 0.25
export const dispatchWindowSize = 60
export const minimumVisibleDurationMs = 0.01

export interface DispatchTimelineScale {
  frameBudgetMs: number
  frameRate: number
  detailThresholdMs: number
  maximum: number
  budgetLineTop: number
  detailZoneTop: number
}

export interface AdaptiveDispatchDetailThreshold {
  thresholdMs: number
  shortAverageMs: number
  sampleSize: number
}

/** Matches Angular DevTools' duration-to-frame-rate calculation, with a configurable cap. */
export function calculateFrameRate(timeSpent: number, maximumFrameRate = 60): number {
  const cap =
    Number.isFinite(maximumFrameRate) && maximumFrameRate > 0
      ? Math.max(1, Math.round(maximumFrameRate))
      : 60
  if (timeSpent <= 0) return cap
  return Math.min(cap, Math.round(1000 / timeSpent))
}

export function resolveDispatchTimelineScale(
  measuredMaximum: number,
  requestedFrameBudgetMs: number,
  requestedDetailThresholdMs: number
): DispatchTimelineScale {
  const frameBudgetMs =
    Number.isFinite(requestedFrameBudgetMs) && requestedFrameBudgetMs > 0
      ? requestedFrameBudgetMs
      : DEFAULT_PERFORMANCE_FRAME_BUDGET_MS
  const safeMeasuredMaximum =
    Number.isFinite(measuredMaximum) && measuredMaximum > 0 ? measuredMaximum : 0
  const detailThresholdMs =
    Number.isFinite(requestedDetailThresholdMs) && requestedDetailThresholdMs >= 0
      ? requestedDetailThresholdMs
      : 0
  const maximum =
    Math.max(safeMeasuredMaximum, frameBudgetMs, detailThresholdMs * 2, 0.1) * domainHeadroom
  const targetFrameRate = Math.max(1, Math.round(1000 / frameBudgetMs))
  const durationScale = createDispatchDurationScale(maximum, detailThresholdMs).range([
    0,
    plotHeight
  ])
  const lineTop = (duration: number): number =>
    chartMargin.top + plotHeight - durationScale(duration)

  return {
    frameBudgetMs,
    frameRate: calculateFrameRate(frameBudgetMs, targetFrameRate),
    detailThresholdMs,
    maximum,
    budgetLineTop: lineTop(frameBudgetMs),
    detailZoneTop: lineTop(detailThresholdMs)
  }
}

/** Uses the fastest 20% of positive visible dispatches to size the expanded detail zone. */
export function resolveAdaptiveDetailThreshold(
  durations: readonly number[],
  requestedFrameBudgetMs: number
): AdaptiveDispatchDetailThreshold {
  const positive = durations
    .filter((duration) => Number.isFinite(duration) && duration > 0)
    .sort((left, right) => left - right)
  if (positive.length === 0) {
    return { thresholdMs: 0, shortAverageMs: 0, sampleSize: 0 }
  }

  const sampleSize = Math.max(1, Math.ceil(positive.length * adaptiveDetailSampleRatio))
  const shortAverageMs =
    positive.slice(0, sampleSize).reduce((total, duration) => total + duration, 0) / sampleSize
  const frameBudgetMs =
    Number.isFinite(requestedFrameBudgetMs) && requestedFrameBudgetMs > 0
      ? requestedFrameBudgetMs
      : DEFAULT_PERFORMANCE_FRAME_BUDGET_MS

  return {
    thresholdMs: Math.min(
      shortAverageMs * adaptiveDetailMultiplier,
      frameBudgetMs * adaptiveDetailBudgetFraction
    ),
    shortAverageMs,
    sampleSize
  }
}

/**
 * Keeps semantic values in milliseconds while reserving an expanded detail zone for
 * sub-threshold durations. Any positive value receives at least six painted pixels.
 */
export function createDispatchDurationScale(
  maximum: number,
  detailThresholdMs: number
): ScaleLinear<number, number> {
  const safeMaximum = Number.isFinite(maximum) && maximum > 0 ? maximum : 1
  const safeThreshold =
    Number.isFinite(detailThresholdMs) && detailThresholdMs > 0
      ? Math.min(detailThresholdMs, safeMaximum / 2)
      : 0
  const domain = safeThreshold ? [0, Number.EPSILON, safeThreshold, safeMaximum] : [0, safeMaximum]
  const scale = scaleLinear<number, number>().domain(domain)
  const applyRange = scale.range.bind(scale)

  scale.range = ((values?: Iterable<number>) => {
    if (values === undefined) return applyRange()
    const [start = 0, end = 1] = Array.from(values)
    if (!safeThreshold) return applyRange([start, end])

    const span = end - start
    const direction = Math.sign(span) || 1
    const available = Math.abs(span)
    const expandedHeight = Math.min(detailZoneHeight, available * 0.4)
    const positiveHeight = Math.min(minimumPositiveBarHeight, expandedHeight * 0.25)
    return applyRange([
      start,
      start + direction * positiveHeight,
      start + direction * expandedHeight,
      end
    ])
  }) as ScaleLinear<number, number>['range']
  scale.copy = () => createDispatchDurationScale(safeMaximum, safeThreshold)

  return scale
}

export function resolveDispatchWindow<T extends Pick<TransactionRecord, 'id'>>(
  records: readonly T[],
  windowStartId: number | null,
  selectedId: number
): {
  visible: readonly T[]
  startIndex: number
  endIndex: number
  selectedIndex: number
} {
  const maximumStartIndex = Math.max(0, records.length - dispatchWindowSize)
  const selectedIndex = records.findIndex((record) => record.id === selectedId)
  const requestedStartIndex =
    windowStartId === null
      ? maximumStartIndex
      : records.findIndex((record) => record.id === windowStartId)
  let startIndex =
    requestedStartIndex < 0
      ? Math.min(Math.max(0, selectedIndex), maximumStartIndex)
      : Math.min(requestedStartIndex, maximumStartIndex)

  if (selectedIndex >= 0 && selectedIndex < startIndex) {
    startIndex = selectedIndex
  } else if (selectedIndex >= startIndex + dispatchWindowSize) {
    startIndex = selectedIndex - dispatchWindowSize + 1
  }

  const endIndex = Math.min(records.length, startIndex + dispatchWindowSize)
  return {
    visible: records.slice(startIndex, endIndex),
    startIndex,
    endIndex,
    selectedIndex
  }
}
