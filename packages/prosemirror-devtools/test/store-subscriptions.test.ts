import { expect, it, vi } from 'vitest'

import { createProseMirrorDevtoolsStore } from '../src/core'
import type { DevtoolsDispatchListener } from '../src/core/types'
import { appendTextTransaction, createTestState } from './helpers'
import { viewForState } from './store-fixture'

it('notifies only the subscriptions affected by a store update', () => {
  const store = createProseMirrorDevtoolsStore()
  let firstState = createTestState()
  const firstView = viewForState(firstState)
  const secondView = viewForState()
  store.register({ id: 'first', view: firstView })
  store.register({ id: 'second', view: secondView })

  const all = vi.fn<() => void>()
  const active = vi.fn<() => void>()
  const descriptors = vi.fn<() => void>()
  const first = vi.fn<() => void>()
  const second = vi.fn<() => void>()
  store.subscribe(all)
  store.subscribeActiveInstance(active)
  store.subscribeInstanceDescriptors(descriptors)
  store.subscribeInstance('first', first)
  store.subscribeInstance('second', second)

  const transaction = appendTextTransaction(firstState, 'x')
  const measurement = store.beginTransaction('first', transaction, firstState, false)
  const applied = firstState.applyTransaction(transaction)
  store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })
  firstState = applied.state
  ;(firstView as { state: typeof firstState }).state = firstState
  expect(all).toHaveBeenCalledOnce()
  expect(first).toHaveBeenCalledOnce()
  expect(active).not.toHaveBeenCalled()
  expect(descriptors).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()

  store.setActiveInstance('second')
  expect(all).toHaveBeenCalledTimes(2)
  expect(active).toHaveBeenCalledOnce()
  expect(first).toHaveBeenCalledOnce()
  expect(descriptors).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()
})

it('publishes nested transaction signals and events at the outermost boundary', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const storeListener = vi.fn<() => void>()
  const instanceListener = vi.fn<() => void>()
  const dispatchListener = vi.fn<DevtoolsDispatchListener>()
  store.subscribe(storeListener)
  store.subscribeInstance('editor', instanceListener)
  store.subscribeDispatch(dispatchListener)

  const outerTransaction = appendTextTransaction(state, 'o')
  const innerTransaction = appendTextTransaction(state, 'i')
  const outer = store.beginTransaction('editor', outerTransaction, state, false)
  const inner = store.beginTransaction('editor', innerTransaction, state, false)
  const innerApplied = state.applyTransaction(innerTransaction)

  store.finishTransaction(inner, {
    stateAfter: innerApplied.state,
    appliedTransactions: innerApplied.transactions
  })

  expect(store.getInstance('editor')?.transactions.map(({ id }) => id)).toEqual([2])
  expect(storeListener).not.toHaveBeenCalled()
  expect(instanceListener).not.toHaveBeenCalled()
  expect(dispatchListener).not.toHaveBeenCalled()

  const outerApplied = state.applyTransaction(outerTransaction)
  store.finishTransaction(outer, {
    stateAfter: outerApplied.state,
    appliedTransactions: outerApplied.transactions
  })

  expect(store.getInstance('editor')?.transactions.map(({ id }) => id)).toEqual([1, 2])
  expect(storeListener).toHaveBeenCalledOnce()
  expect(instanceListener).toHaveBeenCalledOnce()
  expect(dispatchListener).toHaveBeenCalledOnce()
  expect(
    dispatchListener.mock.calls[0]?.[0].map(({ record }: { record: { id: number } }) => record.id)
  ).toEqual([1, 2])
})

it('cannot close an outer notification batch by finishing the inner dispatch twice', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  store.register({ id: 'editor', view: viewForState(state) })
  const listener = vi.fn<DevtoolsDispatchListener>()
  store.subscribeDispatch(listener)
  const outer = store.beginTransaction('editor', state.tr, state, false)
  const inner = store.beginTransaction('editor', state.tr, state, false)
  store.finishTransaction(inner, { stateAfter: state })

  expect(() => store.finishTransaction(inner, { stateAfter: state })).toThrow(/no active batch/i)
  expect(listener).not.toHaveBeenCalled()
  store.finishTransaction(outer, { stateAfter: state })
  expect(listener).toHaveBeenCalledOnce()
  expect(listener.mock.calls[0]?.[0].map(({ record }) => record.id)).toEqual([1, 2])
})

it('does not deliver the current dispatch to subscriptions added during delivery', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  store.register({ id: 'editor', view: viewForState(state) })
  const replacement = vi.fn<() => void>()
  const unsubscribe = store.subscribeDispatch(() => {
    unsubscribe()
    store.subscribeDispatch(replacement)
  })

  const record = () => {
    const measurement = store.beginTransaction('editor', state.tr, state, false)
    store.finishTransaction(measurement, { stateAfter: state })
  }
  record()
  expect(replacement).not.toHaveBeenCalled()
  record()
  expect(replacement).toHaveBeenCalledOnce()
})

it('keeps history unbounded and publishes every completed outer dispatch', () => {
  const store = createProseMirrorDevtoolsStore()
  let state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const storeListener = vi.fn<() => void>()
  const instanceListener = vi.fn<() => void>()
  const dispatchListener = vi.fn<DevtoolsDispatchListener>()
  store.subscribe(storeListener)
  store.subscribeInstance('editor', instanceListener)
  store.subscribeDispatch(dispatchListener)

  for (const text of ['a', 'b', 'c']) {
    const beforeState = state
    const transaction = appendTextTransaction(state, text)
    const measurement = store.beginTransaction('editor', transaction, state, false)
    const applied = state.applyTransaction(transaction)
    state = applied.state
    ;(view as { state: typeof state }).state = state
    store.finishTransaction(measurement, {
      stateAfter: state,
      appliedTransactions: applied.transactions
    })
    expect(measurement.beforeState).toBe(beforeState)
  }

  expect(store.getInstance('editor')?.transactions.map(({ id }) => id)).toEqual([1, 2, 3])
  expect(store.getInstance('editor')?.transactionLimit).toBeNull()
  expect(storeListener).toHaveBeenCalledTimes(3)
  expect(instanceListener).toHaveBeenCalledTimes(3)
  expect(dispatchListener).toHaveBeenCalledTimes(3)
  const events = dispatchListener.mock.calls.flatMap(([batch]) => batch)
  expect(events.map(({ record }) => record.id)).toEqual([1, 2, 3])
  expect(events[0]).toMatchObject({
    instanceId: 'editor',
    beforeState: expect.any(Object),
    stateAfter: expect.any(Object),
    transaction: expect.any(Object)
  })
  expect(store.getSnapshot().instances[0]?.transactions).toHaveLength(3)
})
