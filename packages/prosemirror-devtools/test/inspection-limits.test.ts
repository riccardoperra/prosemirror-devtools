import { Node as ProseMirrorNode } from 'prosemirror-model'
import { EditorState, Plugin } from 'prosemirror-state'
import { expect, it, vi } from 'vitest'

import { createPluginStateInspector } from '../src/core'
import { appendTextTransaction } from './helpers'
import { setup } from './inspection-fixture'
it('shares one traversal budget across all nodes in a document range', () => {
  const { view, client, target } = setup()
  const schema = view.state.schema
  const doc = schema.node(
    'doc',
    null,
    Array.from({ length: 1000 }, () => schema.node('paragraph', null, schema.text('a')))
  )
  view.updateState(EditorState.create({ schema, doc }))
  const traversal = vi.spyOn(ProseMirrorNode.prototype, 'forEach')
  const result = client.query({
    target,
    query: { kind: 'document', from: 0, to: doc.content.size },
    limits: { maxNodes: 10 }
  })
  expect(result.kind).toBe('error')
  expect(traversal.mock.calls.length).toBeLessThanOrEqual(10)
})

it('bounds document work and supports retained historical ranges without an EditorState', () => {
  const { view, client, target } = setup()
  view.dispatch(appendTextTransaction(view.state, ' world'))
  const limits = { maxStringLength: 10 }
  expect(client.query({ target, query: { kind: 'document' }, limits }).kind).toBe('error')
  expect(
    client.query({
      target,
      at: { kind: 'transaction', id: 1 },
      query: { kind: 'document', from: 1, to: 4 },
      limits
    })
  ).toMatchObject({
    kind: 'available',
    value: { kind: 'slice', content: [{ type: 'text', text: 'hel' }] }
  })
  expect(client.query({ target, query: { kind: 'document', from: -1 } }).kind).toBe('error')
  expect(
    client.query({ target, query: { kind: 'transactions' }, limits: { maxItems: 1 } })
  ).toMatchObject({ kind: 'available', value: [{ id: 1 }] })
})

it.each([0, 1])(
  'keeps an unavailable plugin boundary %i distinct from a failed value',
  (failedValue) => {
    const plugin = new Plugin({
      state: { init: () => 0, apply: (_transaction, value) => value + 1 }
    })
    const inspector = createPluginStateInspector({
      id: 'opaque-boundary',
      plugin,
      serialize: (value) => (value === failedValue ? new Map([['count', value]]) : { count: value })
    })
    const { view, client, target } = setup({ inspectors: [inspector] }, [plugin])
    view.dispatch(view.state.tr)
    expect(
      client.query({
        target,
        at: { kind: 'transaction', id: 1 },
        query: { kind: 'contribution', id: 'opaque-boundary' }
      })
    ).toMatchObject({ kind: 'error', coverage: { complete: false } })
    expect(
      client.query({
        target,
        at: { kind: 'transaction', id: 1 },
        query: { kind: 'contributions' }
      })
    ).toMatchObject({ kind: 'available', coverage: { complete: false } })
  }
)

it('returns bounded serialization errors without invoking application getters', () => {
  let getterCalls = 0
  const payload = Object.defineProperty({}, 'danger', {
    enumerable: true,
    get() {
      getterCalls += 1
      return document.body
    }
  })
  const { client, target, view } = setup({
    inspectors: [
      {
        descriptor: {
          id: 'unsafe',
          version: '1',
          label: 'Unsafe',
          description: 'Opaque payload',
          prerequisites: []
        },
        read: () => ({ kind: 'available', value: payload }),
        capture: () => ({ kind: 'available', value: payload })
      }
    ]
  })
  view.dispatch(view.state.tr)
  expect(client.query({ target, query: { kind: 'contribution', id: 'unsafe' } }).kind).toBe('error')
  expect(
    client.query({
      target,
      at: { kind: 'transaction', id: 1 },
      query: { kind: 'contribution', id: 'unsafe' }
    }).kind
  ).toBe('error')
  expect(getterCalls).toBe(0)
  expect(() =>
    JSON.stringify(client.query({ target, query: { kind: 'transaction', id: 1 } }))
  ).not.toThrow()
})

it('declares every nested detail and schema list truncation in its coverage', () => {
  const { store, view, client, target } = setup()
  const transaction = view.state.tr.insertText('a').insertText('b').insertText('c')
  const measurement = store.beginTransaction('editor', transaction, view.state, false)
  const applied = view.state.applyTransaction(transaction)
  view.updateState(applied.state)
  store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })
  const detail = client.query({
    target,
    query: { kind: 'transaction', id: 1 },
    limits: { maxItems: 1 }
  })
  expect(detail).toMatchObject({
    kind: 'available',
    value: { transactions: [{ steps: [expect.any(Object)], maps: [expect.any(Object)] }] },
    coverage: { truncated: true, complete: false }
  })
  expect(
    client.query({ target, query: { kind: 'schema' }, limits: { maxItems: 1 } })
  ).toMatchObject({ kind: 'available', coverage: { truncated: true, complete: false } })
  expect(
    client.query({
      target,
      at: { kind: 'transaction', id: 1, phase: 'before' },
      query: { kind: 'transactions' }
    })
  ).toMatchObject({ kind: 'available', value: [] })
  expect(
    client.query({
      target,
      at: { kind: 'transaction', id: 1, phase: 'before' },
      query: { kind: 'transaction', id: 1 }
    }).kind
  ).toBe('unobserved')
})
