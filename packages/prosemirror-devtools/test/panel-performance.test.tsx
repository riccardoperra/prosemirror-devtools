import { render } from 'solid-js/web'
import { expect, it, vi } from 'vitest'

import { ProseMirrorDevtoolsPanel } from '../src'
import { attachProseMirrorDevtools, createProseMirrorDevtoolsStore } from '../src/core'
import { buildInitializationTimelineEntry } from '../src/panel/features/performance/overview/timeline-bars'
import { appendTextTransaction, createTestState, createTestView } from './helpers'
import { flush } from './performance-fixture'
it('shows dispatches below timer resolution and keeps bars tightly packed', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(100)
  const store = createProseMirrorDevtoolsStore()
  const view = createTestView(createTestState())
  const attachment = attachProseMirrorDevtools({
    id: 'editor',
    performanceMarks: false,
    store,
    view
  })

  // Real state application and view update work occurs, but a quantized clock can return the
  // same value at every boundary.
  view.dispatch(appendTextTransaction(view.state, 'x'))
  expect(store.getInstance('editor')?.transactions[0]).toMatchObject({
    totalDuration: 0,
    applyDuration: 0,
    viewUpdateDuration: 0
  })

  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}

  try {
    await flush(async () => {
      dispose = render(
        () => <ProseMirrorDevtoolsPanel defaultTab="performance" store={store} theme="light" />,
        container
      )
    })
    await flush(async () => {
      await import('../src/panel/features/performance/performance-view')
    })

    const chart = container.querySelector<SVGElement>(
      'svg[aria-label="Dispatch duration bar chart"]'
    )
    const markers = Array.from(
      chart?.querySelectorAll<SVGRectElement>('.ts-chart__bar-y > rect') ?? []
    )

    // State application and view update are both present in one unified stack even though their
    // individual clock deltas are zero.
    expect(markers).toHaveLength(2)
    expect(markers.map((marker) => marker.getAttribute('fill'))).toEqual([
      'var(--prosemirror-devtools-accent)',
      'var(--prosemirror-devtools-success)'
    ])
    expect(
      markers.reduce((height, marker) => height + Number(marker.getAttribute('height')), 0)
    ).toBeGreaterThanOrEqual(5.9)
    // The band itself controls width. A fixed 22px cap previously created large gaps as the
    // panel widened while bars stayed narrow.
    expect(markers.every((marker) => Number(marker.getAttribute('width')) > 22)).toBe(true)
    expect(chart?.textContent).toContain('below the browser timer resolution')
  } finally {
    await flush(async () => {
      dispose()
    })
    attachment.detach()
    view.destroy()
  }
})

it('follows newly recorded dispatches until the user selects history', async () => {
  const store = createProseMirrorDevtoolsStore()
  const view = createTestView(createTestState())
  const attachment = attachProseMirrorDevtools({
    id: 'editor',
    performanceMarks: false,
    store,
    view
  })
  view.dispatch(appendTextTransaction(view.state, 'a'))

  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}

  try {
    await flush(async () => {
      dispose = render(
        () => <ProseMirrorDevtoolsPanel defaultTab="performance" store={store} theme="light" />,
        container
      )
    })
    await flush(async () => {
      await import('../src/panel/features/performance/performance-view')
    })

    const selection = () =>
      container.querySelector<HTMLOutputElement>('[aria-label="Dispatch selection"] output')
    const chart = () => container.querySelector<HTMLElement>('.pm-dispatch-chart')
    expect(selection()?.textContent).toBe('1 / 1')
    expect(chart()?.dataset.selectedId).toBe('1')

    await flush(async () => {
      view.dispatch(appendTextTransaction(view.state, 'b'))
      expect(selection()?.textContent).toBe('1 / 1')
    })
    expect(selection()?.textContent).toBe('2 / 2')
    expect(chart()?.dataset.selectedId).toBe('2')

    // An explicit historical selection is sticky, so live recording does not pull the user's
    // inspection away. Returning to the newest item resumes follow mode.
    await flush(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Select previous dispatch"]')?.click()
    })
    expect(selection()?.textContent).toBe('1 / 2')

    await flush(async () => {
      view.dispatch(appendTextTransaction(view.state, 'c'))
    })
    expect(selection()?.textContent).toBe('1 / 3')
    expect(chart()?.dataset.selectedId).toBe('1')
  } finally {
    await flush(async () => {
      dispose()
    })
    attachment.detach()
    view.destroy()
  }
})

it('shows initialization before the first dispatch and keeps sparse timeline entries packed', async () => {
  let clock = 100
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const store = createProseMirrorDevtoolsStore()
  const view = createTestView(createTestState())

  store.measurePluginHook('editor', 'startup$', 'Startup plugin', 'state.init', () => {
    clock += 3
  })
  store.measurePluginHook('editor', 'startup$', 'Startup plugin', 'view.create', () => {
    clock += 2
  })
  const unregister = store.register({ id: 'editor', label: 'Editor', view })
  const instance = store.getInstance('editor')
  if (!instance) throw new Error('Expected the editor to be registered')
  expect(buildInitializationTimelineEntry(instance)).toMatchObject({
    instanceId: 'editor',
    instanceLabel: 'Editor',
    duration: 5,
    stateInitDuration: 3,
    viewCreateDuration: 2,
    pluginCount: 1,
    hookCount: 2
  })

  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}

  try {
    await flush(async () => {
      dispose = render(
        () => <ProseMirrorDevtoolsPanel defaultTab="performance" store={store} theme="light" />,
        container
      )
    })
    await flush(async () => {
      await import('../src/panel/features/performance/performance-view')
    })

    const chartContainer = container.querySelector<HTMLElement>('.pm-dispatch-chart')
    const chart = container.querySelector<SVGElement>(
      'svg[aria-label="Dispatch duration bar chart"]'
    )
    expect(container.querySelector('.pm-empty')).toBeNull()
    expect(chart).not.toBeNull()
    expect(chart?.textContent).toContain('first yellow bar')
    expect(chartContainer?.dataset.hasInitialization).toBe('true')
    expect(chartContainer?.dataset.slotCount).toBe('61')
    expect(container.querySelector('.pm-chart-legend')?.textContent).toContain('initialization')
    expect(container.querySelector('[aria-label="Dispatch selection"] output')?.textContent).toBe(
      '0 / 0'
    )

    await flush(async () => {
      const transaction = appendTextTransaction(view.state, 'x')
      const measurement = store.beginTransaction('editor', transaction, view.state, false)
      clock += 1
      const applied = view.state.applyTransaction(transaction)
      view.updateState(applied.state)
      store.finishTransaction(measurement, {
        stateAfter: applied.state,
        appliedTransactions: applied.transactions
      })
    })

    const updatedChart = container.querySelector<SVGElement>(
      'svg[aria-label="Dispatch duration bar chart"]'
    )
    const barPositions = [
      ...new Set(
        Array.from(updatedChart?.querySelectorAll('.ts-chart__bar-y > rect') ?? [], (rect) =>
          Number(rect.getAttribute('x'))
        )
      )
    ].sort((left, right) => left - right)
    expect(barPositions).toHaveLength(2)
    expect((barPositions[1] ?? 0) - (barPositions[0] ?? 0)).toBeLessThan(40)

    const widestHorizontalLine = Math.max(
      ...Array.from(updatedChart?.querySelectorAll('line') ?? [], (line) => {
        if (line.getAttribute('y1') !== line.getAttribute('y2')) return 0
        return Math.abs(Number(line.getAttribute('x2')) - Number(line.getAttribute('x1')))
      }),
      0
    )
    expect(widestHorizontalLine).toBeGreaterThan(1_500)
  } finally {
    await flush(async () => {
      dispose()
    })
    unregister()
    view.destroy()
  }
})
