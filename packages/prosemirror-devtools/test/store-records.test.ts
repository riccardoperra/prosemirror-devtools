import { expect, it, vi } from 'vitest'

import {
  markProseMirrorDevtools,
  measureProseMirrorDevtools,
  createProseMirrorDevtoolsStore
} from '../src/core'
import { appendTextTransaction, createTestState } from './helpers'
import { viewForState } from './store-fixture'
it('serializes documents lazily and caches the result', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const transaction = appendTextTransaction(state, 'x')
  const applied = state.applyTransaction(transaction)
  const beforeToJSON = vi.spyOn(state.doc, 'toJSON')
  const afterToJSON = vi.spyOn(applied.state.doc, 'toJSON')
  const measurement = store.beginTransaction('editor', transaction, state, false)

  const record = store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })

  expect(record?.docChanged).toBe(true)
  expect(record?.stepCount).toBe(1)
  expect(beforeToJSON).not.toHaveBeenCalled()
  expect(afterToJSON).not.toHaveBeenCalled()

  expect(record?.docAfter).toMatchObject({
    content: [{ content: [{ text: 'x' }] }]
  })
  expect(beforeToJSON).toHaveBeenCalledOnce()
  expect(afterToJSON).toHaveBeenCalledOnce()

  void record?.docBefore
  void record?.transactions
  void record?.selectionAfter
  expect(beforeToJSON).toHaveBeenCalledOnce()
  expect(afterToJSON).toHaveBeenCalledOnce()
  expect(Object.keys(record ?? {})).toEqual(expect.arrayContaining(['docBefore', 'docAfter']))
})

it('serializes an unchanged document only once', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const transaction = state.tr
  const applied = state.applyTransaction(transaction)
  const toJSON = vi.spyOn(state.doc, 'toJSON')
  const measurement = store.beginTransaction('editor', transaction, state, false)

  const record = store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })

  expect(toJSON).not.toHaveBeenCalled()
  expect(record?.docBefore).toBe(record?.docAfter)
  expect(toJSON).toHaveBeenCalledOnce()
})

it('keeps ProseMirror step JSON lossless', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const text = 'x'.repeat(20_001)
  const transaction = appendTextTransaction(state, text)
  const applied = state.applyTransaction(transaction)
  const measurement = store.beginTransaction('editor', transaction, state, false)

  const record = store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })

  expect(record?.transactions[0]?.steps[0]).toMatchObject({
    slice: { content: [{ text }] }
  })
})

it('keeps transaction metadata as provided', () => {
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })
  const metadata = { source: 'test' }
  const transaction = state.tr.setMeta('payload', metadata)
  const applied = state.applyTransaction(transaction)
  const measurement = store.beginTransaction('editor', transaction, state, false)

  const record = store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })

  expect(record?.transactions[0]?.meta.payload).toBe(metadata)
})

it('records point markers and measured custom spans on the active dispatch', () => {
  let clock = 100
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const store = createProseMirrorDevtoolsStore()
  const state = createTestState()
  const view = viewForState(state)
  store.register({ id: 'editor', view })

  expect(markProseMirrorDevtools('editor', 'outside', { store })).toBe(false)
  const outsideRun = vi.fn<() => void>(() => undefined)
  expect(measureProseMirrorDevtools('editor', 'outside span', outsideRun, { store })).toBe(
    undefined
  )
  expect(outsideRun).toHaveBeenCalledOnce()
  const transaction = appendTextTransaction(state, 'x')
  const measurement = store.beginTransaction('editor', transaction, state, false)
  clock += 2
  expect(
    markProseMirrorDevtools('editor', 'remote steps received', {
      category: 'collaboration',
      tone: 'info',
      data: { count: 3 },
      store
    })
  ).toBe(true)
  const result = measureProseMirrorDevtools(
    'editor',
    'rebase',
    () => {
      clock += 5
      return 'rebased'
    },
    { category: 'collaboration', tone: 'warning', store }
  )
  expect(result).toBe('rebased')

  const applied = state.applyTransaction(transaction)
  const record = store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })
  expect(record?.markers).toEqual([
    {
      label: 'remote steps received',
      category: 'collaboration',
      tone: 'info',
      startOffset: 2,
      duration: null,
      data: { count: 3 }
    },
    {
      label: 'rebase',
      category: 'collaboration',
      tone: 'warning',
      startOffset: 2,
      duration: 5
    }
  ])
})
