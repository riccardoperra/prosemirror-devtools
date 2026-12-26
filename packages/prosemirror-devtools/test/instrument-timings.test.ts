import type { EditorState } from 'prosemirror-state'
import { Plugin } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { afterEach, expect, it, vi } from 'vitest'

import {
  attachProseMirrorDevtools,
  instrumentProseMirrorPlugins,
  createProseMirrorDevtoolsStore
} from '../src/core'
import { appendTextTransaction, createTestState, createTestView } from './helpers'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('preserves generated keys, plugin state, and hook returns while aggregating timings', () => {
  let clock = 100
  let applyCount = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)

  const original = new Plugin<{ count: number }>({
    state: {
      init() {
        clock += 3
        return { count: 0 }
      },
      apply(transaction, value) {
        applyCount += 1
        clock += applyCount === 1 ? 8 : 20
        return transaction.getMeta('increment') ? { count: value.count + 1 } : value
      }
    },
    filterTransaction() {
      clock += 5
      return true
    },
    appendTransaction() {
      clock += 7
      return null
    },
    props: {
      handleKeyDown(_view, event) {
        clock += 11
        return event.key === 'Enter'
      }
    }
  })
  const store = createProseMirrorDevtoolsStore()
  const registeredView = { state: createTestState() } as EditorView
  store.register({ id: 'editor', view: registeredView })

  const [wrapped] = instrumentProseMirrorPlugins([original], {
    instanceId: 'editor',
    store,
    getPluginLabel: () => 'Measured plugin'
  })
  if (!wrapped) throw new Error('Expected the plugin to be instrumented')
  const originalKey = (original as unknown as { key: string }).key
  const wrappedKey = (wrapped as unknown as { key: string }).key
  expect(wrapped).not.toBe(original)
  expect(wrappedKey).toBe(originalKey)

  let state = createTestState({ text: '', plugins: [wrapped] })
  expect(original.getState(state)).toEqual({ count: 0 })

  const records = []
  let handled = false
  for (let index = 0; index < 2; index += 1) {
    const transaction = appendTextTransaction(state, String(index)).setMeta('increment', true)
    const measurement = store.beginTransaction('editor', transaction, state, false)
    const applied = state.applyTransaction(transaction)

    if (index === 0) {
      handled =
        wrapped.props.handleKeyDown?.call(wrapped, registeredView, {
          key: 'Enter'
        } as KeyboardEvent) === true
    }

    const record = store.finishTransaction(measurement, {
      stateAfter: applied.state,
      appliedTransactions: applied.transactions
    })
    records.push(record)
    state = applied.state
    ;(registeredView as { state: EditorState }).state = state
  }

  expect(handled).toBe(true)
  expect(original.getState(state)).toEqual({ count: 2 })
  expect(records[0]?.timings).toEqual([
    expect.objectContaining({ hook: 'filterTransaction', duration: 5 }),
    expect.objectContaining({ hook: 'state.apply', duration: 8 }),
    expect.objectContaining({ hook: 'appendTransaction', duration: 7 }),
    expect.objectContaining({ hook: 'props.handleKeyDown', duration: 11 })
  ])
  expect(records[1]?.timings).toEqual([
    expect.objectContaining({ hook: 'filterTransaction', duration: 5 }),
    expect.objectContaining({ hook: 'state.apply', duration: 20 }),
    expect.objectContaining({ hook: 'appendTransaction', duration: 7 })
  ])

  const summaries = Object.fromEntries(
    (store.getSnapshot().instances[0]?.pluginTimings ?? []).map((summary) => [
      summary.hook,
      summary
    ])
  )
  expect(summaries['state.init']).toMatchObject({
    pluginKey: originalKey,
    pluginLabel: 'Measured plugin',
    count: 1,
    total: 3,
    average: 3,
    max: 3,
    last: 3
  })
  expect(summaries['state.apply']).toMatchObject({
    count: 2,
    total: 28,
    average: 14,
    max: 20,
    last: 20
  })
  expect(summaries.filterTransaction).toMatchObject({ count: 2, total: 10 })
  expect(summaries.appendTransaction).toMatchObject({ count: 2, total: 14 })
  expect(summaries['props.handleKeyDown']).toMatchObject({
    count: 1,
    total: 11
  })
})

it('buffers state initialization and view creation timings until the editor attaches', () => {
  let clock = 50
  vi.spyOn(performance, 'now').mockImplementation(() => clock)

  const original = new Plugin<number>({
    state: {
      init() {
        clock += 4
        return 0
      },
      apply(_transaction, value) {
        return value
      }
    },
    view() {
      clock += 6
      return {}
    }
  })
  const store = createProseMirrorDevtoolsStore()
  const [wrapped] = instrumentProseMirrorPlugins([original], {
    instanceId: 'editor',
    store,
    getPluginLabel: () => 'Early plugin'
  })
  if (!wrapped) throw new Error('Expected the plugin to be instrumented')

  const state = createTestState({ text: '', plugins: [wrapped] })
  const view = createTestView(state)

  expect(store.getSnapshot().instances).toEqual([])

  const attachment = attachProseMirrorDevtools({
    id: 'editor',
    view,
    store,
    performanceMarks: false
  })
  const summaries = Object.fromEntries(
    (store.getSnapshot().instances[0]?.pluginTimings ?? []).map((summary) => [
      summary.hook,
      summary
    ])
  )
  const pluginKey = (original as unknown as { key: string }).key

  expect(summaries['state.init']).toMatchObject({
    pluginKey,
    pluginLabel: 'Early plugin',
    count: 1,
    total: 4,
    average: 4
  })
  expect(summaries['view.create']).toMatchObject({
    pluginKey,
    pluginLabel: 'Early plugin',
    count: 1,
    total: 6,
    average: 6
  })

  attachment.detach()
  view.destroy()
})

it('publishes an updated snapshot when a plugin hook runs outside dispatch', async () => {
  let clock = 100
  vi.spyOn(performance, 'now').mockImplementation(() => clock)

  const original = new Plugin({
    props: {
      handleKeyDown() {
        clock += 9
        return true
      }
    }
  })
  const store = createProseMirrorDevtoolsStore()
  const view = { state: createTestState() } as EditorView
  const unregister = store.register({ id: 'editor', view })
  const [wrapped] = instrumentProseMirrorPlugins([original], {
    instanceId: 'editor',
    store
  })
  if (!wrapped) throw new Error('Expected the plugin to be instrumented')
  const listener = vi.fn<() => void>()
  const unsubscribe = store.subscribe(listener)
  const previousVersion = store.getSnapshot().version

  const handled = wrapped.props.handleKeyDown?.call(wrapped, view, {
    key: 'Enter'
  } as KeyboardEvent)

  expect(handled).toBe(true)
  expect(store.getSnapshot().version).toBe(previousVersion + 1)
  expect(listener).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(listener).toHaveBeenCalledOnce()
  expect(store.getSnapshot().instances[0]?.pluginTimings).toEqual([
    expect.objectContaining({
      hook: 'props.handleKeyDown',
      count: 1,
      total: 9
    })
  ])

  unsubscribe()
  unregister()
})
