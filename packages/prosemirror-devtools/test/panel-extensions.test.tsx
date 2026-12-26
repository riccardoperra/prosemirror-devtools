import { act, createElement } from 'react'
import { render } from 'solid-js/web'
import { afterEach, expect, it, vi } from 'vitest'

import { ProseMirrorDevtoolsPanel } from '../src'
import { createReactDevtoolsExtension } from '../src/adapters/react/extension'
import { createProseMirrorDevtoolsStore, type DevtoolsExtension } from '../src/core'
import { BUILTIN_PANEL_GROUPS } from '../src/panel/panel-registry'
import { appendTextTransaction, createTestState, createTestView } from './helpers'
import { sectionTab, tabsIn } from './panel-tabs'
const reactTestEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
const originalActEnvironment = reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT

afterEach(() => {
  if (originalActEnvironment === undefined) {
    delete reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT
  } else {
    reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment
  }
  document.body.replaceChildren()
})

it('mounts framework-neutral extensions with reactive data and deterministic cleanup', () => {
  const store = createProseMirrorDevtoolsStore()
  const cleanup = vi.fn<() => void>()
  const extension: DevtoolsExtension = {
    id: 'example',
    panels: [
      {
        id: 'live-state',
        title: 'Live state',
        requiresInstance: false,
        mount(container, context) {
          const update = (): void => {
            const instance = context.data.activeInstance()
            container.textContent = instance
              ? `Editor ${instance.id}: ${instance.view.state.doc.textContent}`
              : 'No active editor'
          }
          update()
          const unsubscribe = context.data.activeInstance.subscribe(update)
          return () => {
            unsubscribe()
            cleanup()
          }
        }
      }
    ]
  }
  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(
    () => (
      <ProseMirrorDevtoolsPanel defaultPanel="live-state" extensions={[extension]} store={store} />
    ),
    container
  )
  const view = createTestView(createTestState())
  let unregister = (): void => {}

  try {
    expect(tabsIn(container, 'Inspector sections')).toHaveLength(BUILTIN_PANEL_GROUPS.length + 1)
    expect(container.querySelector('.pm-extension-panel')?.textContent).toBe('No active editor')

    unregister = store.register({ id: 'editor', view })
    expect(container.querySelector('.pm-extension-panel')?.textContent).toBe('Editor editor: ')

    const transaction = appendTextTransaction(view.state, 'x')
    const measurement = store.beginTransaction('editor', transaction, view.state, false)
    const applied = view.state.applyTransaction(transaction)
    view.updateState(applied.state)
    store.finishTransaction(measurement, {
      stateAfter: applied.state,
      appliedTransactions: applied.transactions
    })
    expect(container.querySelector('.pm-extension-panel')?.textContent).toBe('Editor editor: x')

    sectionTab(container, 'Document').click()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(container.querySelector('.pm-extension-panel')).toBeNull()
  } finally {
    dispose()
    unregister()
    view.destroy()
  }
})

it('supports controlled extension navigation and the React adapter', async () => {
  reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = true
  const onActivePanelChange = vi.fn<(panelId: string) => void>()
  const extension = createReactDevtoolsExtension({
    id: 'react-example',
    panels: [
      {
        id: 'react-panel',
        title: 'React panel',
        requiresInstance: false,
        render: () =>
          createElement('div', { 'data-testid': 'react-extension' }, 'React extension content')
      }
    ]
  })
  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}

  try {
    await act(async () => {
      dispose = render(
        () => (
          <ProseMirrorDevtoolsPanel
            activePanel="react-panel"
            extensions={[extension]}
            onActivePanelChange={onActivePanelChange}
          />
        ),
        container
      )
    })
    expect(container.querySelector('[data-testid="react-extension"]')?.textContent).toBe(
      'React extension content'
    )

    sectionTab(container, 'Document').click()
    expect(onActivePanelChange).toHaveBeenLastCalledWith('state')
    expect(container.querySelector('[data-testid="react-extension"]')).not.toBeNull()
  } finally {
    await act(async () => dispose())
  }
})

it('aborts React extension lifecycle signals before unmounting', async () => {
  reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = true
  const renderedSignals: AbortSignal[] = []
  const extension = createReactDevtoolsExtension({
    id: 'react-lifecycle-example',
    panels: [
      {
        id: 'react-lifecycle-panel',
        title: 'React lifecycle panel',
        requiresInstance: false,
        render: (context) => {
          renderedSignals.push(context.host.signal)
          return createElement(
            'div',
            { 'data-testid': 'react-lifecycle-extension' },
            context.host.signal.aborted ? 'disposed' : 'mounted'
          )
        }
      }
    ]
  })
  const container = document.createElement('div')
  document.body.append(container)
  let dispose = (): void => {}
  let activeSignal: AbortSignal | undefined

  try {
    await act(async () => {
      dispose = render(
        () => (
          <ProseMirrorDevtoolsPanel defaultPanel="react-lifecycle-panel" extensions={[extension]} />
        ),
        container
      )
    })

    expect(container.querySelector('[data-testid="react-lifecycle-extension"]')?.textContent).toBe(
      'mounted'
    )
    activeSignal = renderedSignals.at(-1)
    expect(activeSignal?.aborted).toBe(false)
  } finally {
    await act(async () => dispose())
  }

  expect(activeSignal?.aborted).toBe(true)
})
