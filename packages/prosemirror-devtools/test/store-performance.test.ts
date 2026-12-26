import { type Mock, expect, it, vi } from 'vitest'

import { createProseMirrorDevtoolsStore } from '../src/core'
import { appendTextTransaction, createTestState } from './helpers'
import { viewForState } from './store-fixture'
function checkDispatchMeasures(measure: Mock<Performance['measure']>) {
  expect(measure).toHaveBeenCalledTimes(8)
  expect(measure.mock.calls.some(([name]) => String(name).startsWith('Fast plugin ·'))).toBe(false)
  expect(
    measure.mock.calls.some(([, options]) => {
      const detail = (options as { detail?: { devtools?: { track?: string } } }).detail
      return ['Custom dispatch', 'State apply', 'View update'].includes(
        detail?.devtools?.track ?? ''
      )
    })
  ).toBe(false)
  expect(measure).toHaveBeenCalledWith(
    'Dispatch #1 · editor · session1',
    expect.objectContaining({
      start: 100,
      duration: 10,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          dataType: 'track-entry',
          track: 'Dispatches',
          trackGroup: 'Editor diagnostics',
          properties: expect.arrayContaining([
            ['Dispatcher', 'custom'],
            ['Custom callback duration', '10.00 ms']
          ])
        })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'Slow plugin · state.apply · editor #1 [session1] · 1',
    expect.objectContaining({
      start: 101,
      duration: 2,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          track: 'Dispatches',
          trackGroup: 'Editor diagnostics'
        })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'State apply · editor #1 [session1] · 1',
    expect.objectContaining({
      start: 100,
      duration: 3,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({ track: 'Dispatches' })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'View update · editor #1 [session1] · 2',
    expect.objectContaining({
      start: 104,
      duration: 6,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({ track: 'Dispatches' })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'Slow plugin · props.decorations · editor #1 [session1] · 3',
    expect.objectContaining({
      start: 105,
      duration: 2,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({ track: 'Dispatches' })
      })
    })
  )
}
function checkMarkerMeasures(measure: Mock<Performance['measure']>, mark: Performance['mark']) {
  expect(measure).toHaveBeenCalledWith(
    'Rebase · editor #1 [session1] · 2',
    expect.objectContaining({
      start: 107,
      duration: 3,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          track: 'Markers',
          trackGroup: 'Editor diagnostics',
          color: 'tertiary-dark'
        })
      })
    })
  )
  expect(mark).toHaveBeenCalledWith(
    'Remote steps · editor #1 [session1] · 1',
    expect.objectContaining({
      startTime: 107,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          dataType: 'marker',
          color: 'primary-light',
          properties: expect.arrayContaining([['count', '2']])
        })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'Remote steps · editor #1 [session1] · 1 · track',
    expect.objectContaining({
      start: 107,
      duration: 0,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          dataType: 'track-entry',
          track: 'Markers',
          trackGroup: 'Editor diagnostics'
        })
      })
    })
  )
  expect(measure).toHaveBeenCalledWith(
    'Custom code · editor #1 [session1] · 1',
    expect.objectContaining({
      start: 103,
      duration: 1,
      detail: expect.objectContaining({
        devtools: expect.objectContaining({
          track: 'Dispatches',
          properties: expect.arrayContaining([
            ['Start offset', '3.00 ms'],
            ['End offset', '4.00 ms'],
            ['Duration', '1.00 ms']
          ])
        })
      })
    })
  )
}
it('emits opt-in Chrome Performance tracks and markers with exact dispatch offsets', () => {
  let clock = 100
  const mark = vi.fn<Performance['mark']>()
  const measure = vi.fn<Performance['measure']>()
  const clearMarks = vi.fn<Performance['clearMarks']>()
  const clearMeasures = vi.fn<Performance['clearMeasures']>()
  const originalPerformance = globalThis.performance
  Object.defineProperty(globalThis, 'performance', {
    configurable: true,
    value: { now: () => clock, mark, measure, clearMarks, clearMeasures }
  })

  try {
    const store = createProseMirrorDevtoolsStore()
    const state = createTestState()
    const view = viewForState(state)
    store.register({ id: 'editor', label: 'Article editor', sessionId: 'session1', view })
    const transaction = appendTextTransaction(state, 'x')
    const measurement = store.beginTransaction('editor', transaction, state, false, {
      trackGroup: 'Editor diagnostics',
      pluginHookThresholdMs: 1
    })

    const applyStartedAt = clock
    clock += 1
    store.measurePluginHook('editor', 'slow$', 'Slow plugin', 'state.apply', () => {
      clock += 2
    })
    store.measurePluginHook('editor', 'fast$', 'Fast plugin', 'state.apply', () => undefined)
    store.recordPhase(measurement, 'apply', clock - applyStartedAt, applyStartedAt)

    clock += 1
    const viewStartedAt = clock
    clock += 1
    store.measurePluginHook('editor', 'slow$', 'Slow plugin', 'props.decorations', () => {
      clock += 2
    })
    store.addMarker('editor', 'Remote steps', {
      category: 'collaboration',
      tone: 'info',
      data: { count: 2 }
    })
    store.measureMarker(
      'editor',
      'Rebase',
      () => {
        clock += 3
      },
      { category: 'collaboration', tone: 'warning' }
    )
    store.recordPhase(measurement, 'viewUpdate', clock - viewStartedAt, viewStartedAt)
    store.recordPhase(measurement, 'customDispatch', clock - 100, 100)

    const applied = state.applyTransaction(transaction)
    store.finishTransaction(measurement, {
      stateAfter: applied.state,
      appliedTransactions: applied.transactions
    })
    checkDispatchMeasures(measure)
    checkMarkerMeasures(measure, mark)
    store.clearTransactions('editor')
    expect(clearMeasures).toHaveBeenCalledWith('Dispatch #1 · editor · session1')
    expect(clearMeasures).toHaveBeenCalledWith(
      'Slow plugin · state.apply · editor #1 [session1] · 1'
    )
    expect(clearMeasures).toHaveBeenCalledWith('Rebase · editor #1 [session1] · 2')
    expect(clearMeasures).toHaveBeenCalledWith('Remote steps · editor #1 [session1] · 1 · track')
    expect(clearMeasures).toHaveBeenCalledWith('Custom code · editor #1 [session1] · 1')
    expect(clearMarks).toHaveBeenCalledWith('Remote steps · editor #1 [session1] · 1')
  } finally {
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: originalPerformance
    })
  }
})
