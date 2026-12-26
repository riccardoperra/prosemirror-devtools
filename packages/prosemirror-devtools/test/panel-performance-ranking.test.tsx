import { render } from 'solid-js/web'
import { expect, it, vi } from 'vitest'

import { ProseMirrorDevtoolsPanel } from '../src'
import { createProseMirrorDevtoolsStore } from '../src/core'
import { appendTextTransaction, createTestState, createTestView } from './helpers'
import { flush } from './performance-fixture'
it('collapses very fast plugins in the ranking and expands them on demand', async () => {
  let clock = 200
  vi.spyOn(performance, 'now').mockImplementation(() => clock)

  const store = createProseMirrorDevtoolsStore()
  const view = createTestView(createTestState())
  const unregister = store.register({ id: 'editor', view })
  const transaction = appendTextTransaction(view.state, 'x')
  const measurement = store.beginTransaction('editor', transaction, view.state, false)

  for (let index = 0; index < 8; index += 1) {
    store.measurePluginHook('editor', `fast-${index}$`, `Fast ${index + 1}`, 'state.apply', () => {
      clock += 0.005
    })
  }
  clock += 10
  store.finishTransaction(measurement, {
    stateAfter: view.state,
    appliedTransactions: []
  })

  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}

  try {
    await flush(async () => {
      dispose = render(
        () => (
          <ProseMirrorDevtoolsPanel
            defaultTab="performance"
            performanceDetailThresholdMs={0.25}
            performanceFrameBudgetMs={8}
            store={store}
            theme="light"
          />
        ),
        container
      )
    })
    await flush(async () => {
      await import('../src/panel/features/performance/performance-view')
    })

    const disclosure = container.querySelector<HTMLButtonElement>(
      '.pm-fast-plugin-disclosure > button'
    )
    expect(container.querySelector('.pm-frame-budget-label')?.textContent).toBe(
      'Frame budget: 8.00 ms (125 FPS target)'
    )
    expect(
      container.querySelector('[aria-label="Dispatch duration bar chart"]')?.textContent
    ).toContain('The threshold is configured explicitly.')
    expect(
      container.querySelector<HTMLElement>('.pm-dispatch-chart')?.dataset.detailThresholdMode
    ).toBe('fixed')
    const collapsedChart = container.querySelector<SVGElement>(
      'svg[aria-label="Plugin cost ranking"]'
    )
    expect(disclosure?.textContent).toContain('3 plugins < 0.01 ms')
    expect(disclosure?.getAttribute('aria-expanded')).toBe('false')
    expect(collapsedChart?.textContent).toContain('Fast 5')
    expect(collapsedChart?.textContent).not.toContain('Fast 6')

    await flush(async () => {
      disclosure?.click()
    })

    const expandedChart = container.querySelector<SVGElement>(
      'svg[aria-label="Plugin cost ranking"]'
    )
    expect(disclosure?.getAttribute('aria-expanded')).toBe('true')
    expect(disclosure?.textContent).toContain('Hide 3 plugins under 0.01 ms')
    expect(expandedChart?.textContent).toContain('Fast 8')

    const timelineButton = container.querySelector<HTMLButtonElement>(
      '[aria-label="Dispatch cost view"] button:last-child'
    )
    await flush(async () => {
      timelineButton?.click()
    })

    const tinyCallLanes = Array.from(
      container.querySelectorAll<HTMLElement>('.pm-timeline-lane-label[data-kind="plugin"]')
    )
    const timeline = container.querySelector<SVGElement>(
      'svg[aria-label="Ordered synchronous dispatch timeline"]'
    )
    const allIntervals = Array.from(timeline?.querySelectorAll('.ts-chart__rect rect') ?? [])
    const tinyCallIntervals = allIntervals.slice(-8)
    expect(tinyCallLanes.map((lane) => Number(lane.dataset.sequence))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8
    ])
    expect(tinyCallIntervals).toHaveLength(8)
    expect(
      tinyCallIntervals.every((interval) => {
        const width = Number(interval.getAttribute('width'))
        const height = Number(interval.getAttribute('height'))
        return width >= 1.9 && width <= 2.1 && height > width
      })
    ).toBe(true)
    expect(timeline?.querySelector('.ts-chart__dot')).toBeNull()
  } finally {
    await flush(async () => {
      dispose()
    })
    unregister()
    view.destroy()
  }
})
