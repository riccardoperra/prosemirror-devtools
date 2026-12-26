import { expect, it } from 'vitest'

import {
  calculateFrameRate,
  createDispatchDurationScale,
  resolveAdaptiveDetailThreshold,
  resolveDispatchTimelineScale
} from '../src/panel/features/performance/overview/timeline-scale'

it('uses the configured frame budget as the timeline scale floor', () => {
  const fastScale = resolveDispatchTimelineScale(0.5, 20, 0.5)
  const slowScale = resolveDispatchTimelineScale(40, 20, 0.5)
  const fallbackScale = resolveDispatchTimelineScale(0.5, Number.NaN, 0.5)
  const adaptiveDetail = resolveAdaptiveDetailThreshold([0.1, 0.2, 0.3, 0.4, 1, 2, 3, 4, 5, 6], 20)

  expect(fastScale.frameBudgetMs).toBe(20)
  expect(fastScale.frameRate).toBe(50)
  expect(fastScale.detailThresholdMs).toBe(0.5)
  expect(fastScale.maximum).toBeCloseTo(23)
  expect(slowScale.maximum).toBeCloseTo(46)
  expect(fallbackScale.frameBudgetMs).toBeCloseTo(1000 / 60)
  expect(adaptiveDetail.sampleSize).toBe(2)
  expect(adaptiveDetail.shortAverageMs).toBeCloseTo(0.15)
  expect(adaptiveDetail.thresholdMs).toBeCloseTo(0.6)
  expect(calculateFrameRate(0)).toBe(60)
  expect(calculateFrameRate(17.7)).toBe(56)

  const detailScale = createDispatchDurationScale(fastScale.maximum, 0.5).range([0, 114])
  expect(detailScale(Number.EPSILON)).toBeCloseTo(6)
  expect(detailScale(0.1)).toBeGreaterThan(6)
  expect(detailScale(0.2)).toBeGreaterThan(detailScale(0.1))
  expect(detailScale(0.5)).toBeCloseTo(42)
})
