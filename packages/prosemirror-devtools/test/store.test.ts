import { expect, it, vi } from 'vitest'

import { createProseMirrorDevtoolsStore } from '../src/core'
import { appendTextTransaction, createTestState } from './helpers'
import { viewForState } from './store-fixture'
it('switches between registered instances and selects a fallback when active one unregisters', () => {
  const store = createProseMirrorDevtoolsStore()
  const listener = vi.fn<() => void>()
  const unsubscribe = store.subscribe(listener)
  const firstView = viewForState()
  const secondView = viewForState()

  const unregisterFirst = store.register({
    id: 'first',
    label: 'First editor',
    view: firstView
  })
  const unregisterSecond = store.register({
    id: 'second',
    label: 'Second editor',
    view: secondView
  })

  expect(store.getSnapshot()).toMatchObject({
    activeInstanceId: 'first',
    instances: [
      { id: 'first', label: 'First editor', transactionLimit: null, view: firstView },
      { id: 'second', label: 'Second editor', transactionLimit: null, view: secondView }
    ]
  })

  store.setActiveInstance('second')
  expect(store.getSnapshot().activeInstanceId).toBe('second')

  unregisterSecond()
  expect(store.getSnapshot()).toMatchObject({
    activeInstanceId: 'first',
    instances: [{ id: 'first' }]
  })

  unregisterSecond()
  expect(listener).toHaveBeenCalledTimes(4)
  expect(() => store.setActiveInstance('missing')).toThrow(
    'Cannot activate unknown ProseMirror editor "missing".'
  )

  unregisterFirst()
  expect(store.getSnapshot()).toMatchObject({
    activeInstanceId: null,
    instances: []
  })

  unsubscribe()
  store.register({ id: 'third', view: viewForState() })
  expect(listener).toHaveBeenCalledTimes(5)
})

it('ignores unregister requests for a different view and rejects duplicate ids', () => {
  const store = createProseMirrorDevtoolsStore()
  const registeredView = viewForState()
  const otherView = viewForState()

  store.register({ id: 'editor', view: registeredView })
  store.unregister('editor', otherView)

  expect(store.getSnapshot().instances).toHaveLength(1)
  expect(() => store.register({ id: 'editor', view: otherView })).toThrow(
    'A ProseMirror editor with id "editor" is already registered.'
  )
})

it('treats repeated same-view registrations as independent leases', () => {
  const store = createProseMirrorDevtoolsStore()
  const view = viewForState()
  const releaseFirst = store.register({ id: 'editor', view })
  const releaseSecond = store.register({ id: 'editor', view })

  releaseFirst()
  expect(store.getInstance('editor')?.view).toBe(view)
  releaseFirst()
  expect(store.getInstance('editor')?.view).toBe(view)

  releaseSecond()
  expect(store.getInstance('editor')).toBeUndefined()
})

it('does not release a replacement registration through an older lease for the same view', () => {
  const store = createProseMirrorDevtoolsStore()
  const view = viewForState()
  const releaseOld = store.register({ id: 'editor', view })
  store.unregister('editor')
  const releaseCurrent = store.register({ id: 'editor', view })

  releaseOld()
  expect(store.getInstance('editor')?.view).toBe(view)

  releaseCurrent()
  expect(store.getInstance('editor')).toBeUndefined()
})

it('clamps a negative transaction limit when the same view is registered again', () => {
  const store = createProseMirrorDevtoolsStore()
  let state = createTestState()
  const view = viewForState(state)

  store.register({ id: 'editor', view, transactionLimit: 3 })
  store.register({ id: 'editor', view, transactionLimit: -10 })

  expect(store.getSnapshot().instances[0]?.transactionLimit).toBe(1)

  for (const text of ['a', 'b']) {
    const transaction = appendTextTransaction(state, text)
    const measurement = store.beginTransaction('editor', transaction, state, false)
    const applied = state.applyTransaction(transaction)

    expect(() =>
      store.finishTransaction(measurement, {
        stateAfter: applied.state,
        appliedTransactions: applied.transactions
      })
    ).not.toThrow()

    state = applied.state
    ;(view as { state: typeof state }).state = state
  }

  expect(store.getSnapshot().instances[0]?.transactions).toHaveLength(1)
  expect(store.getSnapshot().instances[0]?.transactions[0]?.docAfter).toMatchObject({
    content: [{ content: [{ text: 'ab' }] }]
  })
})

it('keeps only the configured number of transaction records and clears profiling data', () => {
  const store = createProseMirrorDevtoolsStore()
  let state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view, transactionLimit: 2 })

  for (const text of ['a', 'b', 'c']) {
    const transaction = appendTextTransaction(state, text)
    const measurement = store.beginTransaction('editor', transaction, state, false)
    store.measurePluginHook('editor', 'slow-plugin$', 'Slow plugin', 'state.apply', () => undefined)
    store.recordPhase(measurement, 'apply', 2)
    store.recordPhase(measurement, 'viewUpdate', 3)

    const applied = state.applyTransaction(transaction)
    const record = store.finishTransaction(measurement, {
      stateAfter: applied.state,
      appliedTransactions: applied.transactions
    })
    state = applied.state
    ;(view as { state: typeof state }).state = state

    expect(record).toMatchObject({
      instanceId: 'editor',
      applyDuration: 2,
      viewUpdateDuration: 3,
      customDispatchDuration: null,
      appliedTransactionCount: 1,
      appendedTransactionCount: 0,
      docChanged: true,
      stepCount: 1
    })
  }

  const instance = store.getSnapshot().instances[0]
  expect(instance?.dispatchCount).toBe(3)
  expect(instance?.transactions.map((record) => record.id)).toEqual([2, 3])
  expect(instance?.transactions.at(-1)?.docAfter).toMatchObject({
    content: [{ content: [{ text: 'abc' }] }]
  })
  expect(instance?.pluginTimings).toEqual([
    expect.objectContaining({
      pluginKey: 'slow-plugin$',
      hook: 'state.apply',
      count: 3
    })
  ])

  store.clearTransactions('editor')
  expect(store.getSnapshot().instances[0]).toMatchObject({
    dispatchCount: 3,
    transactions: [],
    pluginTimings: []
  })
})

it('keeps unscoped timings separate from a literal star session id', () => {
  const store = createProseMirrorDevtoolsStore()
  store.measurePluginHook('editor', 'unscoped$', 'Unscoped', 'state.init', () => undefined)
  store.measurePluginHook('editor', 'scoped$', 'Scoped', 'state.init', () => undefined, '*')
  store.register({ id: 'editor', sessionId: '*', view: viewForState() })

  expect(store.getInstance('editor')?.pluginTimings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ pluginKey: 'unscoped$', count: 1 }),
      expect.objectContaining({ pluginKey: 'scoped$', count: 1 })
    ])
  )
})

it('buffers startup hooks only before an instance registers', () => {
  const store = createProseMirrorDevtoolsStore()
  store.measurePluginHook('editor', 'startup$', 'Startup', 'state.init', () => undefined)
  store.measurePluginHook('editor', 'runtime$', 'Runtime', 'state.apply', () => undefined)
  store.register({ id: 'editor', view: viewForState() })

  expect(store.getInstance('editor')?.pluginTimings).toEqual([
    expect.objectContaining({ pluginKey: 'startup$', hook: 'state.init', count: 1 })
  ])
})

it('publishes plugin hook timings outside a dispatch once per microtask', async () => {
  const store = createProseMirrorDevtoolsStore()
  store.register({ id: 'editor', view: viewForState() })
  const instance = vi.fn<() => void>()
  const snapshot = vi.fn<() => void>()
  store.subscribeInstance('editor', instance)
  store.subscribe(snapshot)

  for (const pluginKey of ['first$', 'second$', 'third$']) {
    store.measurePluginHook('editor', pluginKey, pluginKey, 'props.handleKeyDown', () => false)
  }

  expect(store.getInstance('editor')?.pluginTimings).toHaveLength(3)
  expect(instance).not.toHaveBeenCalled()
  expect(snapshot).not.toHaveBeenCalled()

  await Promise.resolve()
  expect(instance).toHaveBeenCalledOnce()
  expect(snapshot).toHaveBeenCalledOnce()
})
