import { Plugin, PluginKey } from 'prosemirror-state'
import { expect, it, vi } from 'vitest'

import {
  createPluginStateInspector,
  createProseMirrorInspectionClient,
  createProseMirrorDevtoolsSession,
  createProseMirrorDevtoolsStore
} from '../src/core'
import { appendTextTransaction, createTestState, createTestView } from './helpers'
import { cleanups, available, setup } from './inspection-fixture'
import { required } from './required'
it('pins related reads and expires a live point when the state advances', () => {
  const { view, client, target } = setup()
  const point = available(client.pin({ target }))
  expect(available(client.read({ point, query: { kind: 'document' } }))).toEqual({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello' }] }]
  })
  expect(available(client.read({ point, query: { kind: 'selection' } }))).toMatchObject({
    type: 'text',
    from: 1,
    to: 1,
    empty: true
  })
  view.dispatch(appendTextTransaction(view.state, '!'))
  expect(client.read({ point, query: { kind: 'document' } }).kind).toBe('expired')
  expect(
    client.query({
      target,
      query: { kind: 'document' },
      at: { kind: 'transaction', id: 1, phase: 'before' }
    })
  ).toMatchObject({ kind: 'available', value: { content: [{ content: [{ text: 'hello' }] }] } })
})

it('invalidates remounted targets even when the caller reuses a session ID', () => {
  const { store, session, view, client, target } = setup({ sessionId: 'reused' })
  const firstPoint = available(client.pin({ target }))
  session.dispose()
  const replacement = createProseMirrorDevtoolsSession({
    id: 'editor',
    sessionId: 'reused',
    store,
    performanceMarks: false
  })
  replacement.attach(view)
  cleanups.push(() => replacement.dispose())
  const current = client.listEditors()[0]?.target
  expect(current?.generation).not.toBe(target.generation)
  expect(client.pin({ target }).kind).toBe('expired')
  expect(client.read({ point: firstPoint, query: { kind: 'selection' } }).kind).toBe('expired')
  expect(client.pin({ target: { ...target, sourceId: 'another-source' } }).kind).toBe('unsupported')
})

it('reads historical provider evidence without substituting current plugin state', () => {
  const plugin = new Plugin({
    key: new PluginKey('counter'),
    state: { init: () => 0, apply: (_transaction, value) => value + 1 }
  })
  const inspector = createPluginStateInspector({
    id: 'counter',
    plugin,
    serialize: (value) => ({ count: value })
  })
  const { view, client, target } = setup({ inspectors: [inspector] }, [plugin])
  view.dispatch(view.state.tr)
  view.dispatch(view.state.tr)
  const historical = client.query({
    target,
    at: { kind: 'transaction', id: 1 },
    query: { kind: 'contribution', id: 'counter' }
  })
  expect(historical).toMatchObject({
    kind: 'available',
    value: { before: { value: { count: 0 } }, after: { value: { count: 1 } }, changed: true }
  })
  expect(client.query({ target, query: { kind: 'contribution', id: 'counter' } })).toMatchObject({
    kind: 'available',
    value: { count: 2 }
  })
  expect(
    client.query({ target, at: { kind: 'transaction', id: 1 }, query: { kind: 'plugins' } }).kind
  ).toBe('unobserved')
  expect(
    client.query({
      target,
      at: { kind: 'transaction', id: 1, phase: 'before' },
      query: { kind: 'contribution', id: 'counter' }
    }).kind
  ).toBe('unobserved')
})

it('distinguishes disabled, unobserved, expired, and paused capture from current state', () => {
  const { view, client, session, target } = setup({ transactionLimit: 1 })
  expect(client.query({ target, query: { kind: 'events' } }).kind).toBe('disabled')
  expect(client.query({ target, query: { kind: 'transaction', id: 1 } }).kind).toBe('unobserved')
  view.dispatch(appendTextTransaction(view.state, 'a'))
  session.pauseCapture()
  view.dispatch(appendTextTransaction(view.state, 'b'))
  expect(client.query({ target, query: { kind: 'document' } })).toMatchObject({
    kind: 'available',
    value: { content: [{ content: [{ text: 'helloab' }] }] }
  })
  expect(client.query({ target, query: { kind: 'transaction', id: 2 } })).toMatchObject({
    kind: 'unobserved',
    coverage: { gaps: [{ reason: 'paused', firstDispatchId: 2, lastDispatchId: 2 }] }
  })
  session.resumeCapture()
  view.dispatch(appendTextTransaction(view.state, 'c'))
  expect(
    client.query({ target, at: { kind: 'transaction', id: 1 }, query: { kind: 'document' } }).kind
  ).toBe('expired')
  expect(client.query({ target, query: { kind: 'transactions' } })).toMatchObject({
    kind: 'available',
    value: [{ id: 3 }],
    coverage: { complete: false }
  })
})

it('explains missing handler evidence when diagnostics run without instrumented plugins', () => {
  const store = createProseMirrorDevtoolsStore()
  const session = createProseMirrorDevtoolsSession({
    id: 'attach-only',
    store,
    diagnostics: true,
    performanceMarks: false
  })
  const view = createTestView(createTestState({ text: 'hello' }))
  session.attach(view)
  cleanups.push(
    () => view.destroy(),
    () => session.dispose()
  )
  const client = createProseMirrorInspectionClient({ store })
  const editor = required(client.listEditors()[0])
  const evidence = (id: string) =>
    editor.capabilities.find((capability) => capability.id === id)?.evidence
  for (const id of ['events', 'decorations', 'nodeViews'])
    expect(evidence(id)).toMatchObject({
      kind: 'unobserved',
      reason: expect.stringContaining('not instrumented')
    })
  expect(evidence('transactions')).toMatchObject({ kind: 'available' })

  const target = editor.target
  view.dispatch(appendTextTransaction(view.state, '!'))
  expect(client.query({ target, query: { kind: 'events' } })).toMatchObject({
    kind: 'unobserved',
    reason: expect.stringContaining('session.instrumentPlugins')
  })
  expect(client.query({ target, query: { kind: 'decorations' } })).toMatchObject({
    kind: 'unobserved',
    reason: expect.stringContaining('not instrumented')
  })

  required(session.diagnostics).traceCommand('Bold', () => true)
  expect(client.query({ target, query: { kind: 'events' } })).toMatchObject({
    kind: 'available',
    value: [{ name: 'Bold' }],
    coverage: { notes: [expect.stringContaining('traced commands only')] }
  })
})

it('keeps the generic empty-trace reason when plugins are instrumented', () => {
  const { client, target } = setup({ diagnostics: true })
  const editor = required(client.listEditors()[0])
  expect(
    editor.capabilities.find((capability) => capability.id === 'events')?.evidence
  ).toMatchObject({ kind: 'available' })
  expect(client.query({ target, query: { kind: 'events' } })).toMatchObject({
    kind: 'unobserved',
    reason: expect.stringContaining('An empty trace does not prove')
  })
})

it('uses explicit targets independently of the active panel editor and publishes subscriptions', () => {
  const { store, view, client, target } = setup({ diagnostics: true })
  const otherView = createTestView(createTestState({ text: 'other' }))
  const otherSession = createProseMirrorDevtoolsSession({
    id: 'other',
    store,
    performanceMarks: false
  })
  otherSession.attach(otherView)
  cleanups.push(
    () => otherView.destroy(),
    () => otherSession.dispose()
  )
  const listener = vi.fn<() => void>()
  const unsubscribe = client.subscribe({ target }, listener)
  store.setActiveInstance('other')
  expect(available(client.query({ target, query: { kind: 'document' } }))).toMatchObject({
    content: [{ content: [{ text: 'hello' }] }]
  })
  expect(listener).not.toHaveBeenCalled()
  view.dispatch(view.state.tr)
  expect(listener).toHaveBeenCalled()
  unsubscribe()
  listener.mockClear()
  view.dispatch(view.state.tr)
  expect(listener).not.toHaveBeenCalled()
  expect(client.catalog().queries.map((query) => query.kind)).toEqual(
    expect.arrayContaining(['events', 'plugins', 'contribution'])
  )
})

it('publishes diagnostics through the committed core boundary, including events without dispatch', () => {
  const { store, session, view, client, target } = setup({ diagnostics: true })
  const observedIds: number[][] = []
  client.subscribe({ target }, () => {
    observedIds.push(store.getInstance('editor')?.transactions.map((record) => record.id) ?? [])
  })
  session.diagnostics?.traceCommand('write', () => view.dispatch(view.state.tr))
  expect(observedIds).toEqual([[1], [1]])
  observedIds.length = 0
  session.diagnostics?.traceCommand('without-dispatch', () => false)
  expect(observedIds).toEqual([[1]])
  expect(
    client.query({ target, query: { kind: 'events', name: 'without-dispatch' } })
  ).toMatchObject({
    kind: 'available',
    value: [{ name: 'without-dispatch', handled: false, dispatches: [] }]
  })
})

it('declares evicted and cleared diagnostic evidence instead of treating absence as a negative', () => {
  const { session, client, target } = setup({ diagnostics: { limit: 2 } })
  for (const name of ['first', 'second', 'third'])
    session.diagnostics?.traceCommand(name, () => false)
  const retained = client.query({ target, query: { kind: 'events', afterId: 0 } })
  expect(retained).toMatchObject({
    kind: 'available',
    value: [{ id: 2 }, { id: 3 }],
    coverage: { complete: false }
  })
  expect(retained.coverage.notes.join(' ')).toContain(
    '1 event observations were evicted or cleared'
  )
  session.diagnostics?.clearEvents()
  expect(client.query({ target, query: { kind: 'events' } })).toMatchObject({
    kind: 'expired',
    coverage: { complete: false }
  })
})

it('expires retained points after eviction and after an explicit history clear', () => {
  const { session, store, view, client, target } = setup({ transactionLimit: 1 })
  view.dispatch(view.state.tr)
  const first = available(client.pin({ target, at: { kind: 'transaction', id: 1 } }))
  view.dispatch(view.state.tr)
  expect(client.read({ point: first, query: { kind: 'selection' } }).kind).toBe('expired')
  const second = available(client.pin({ target, at: { kind: 'transaction', id: 2 } }))
  store.clearTransactions(session.id)
  expect(client.read({ point: second, query: { kind: 'document' } }).kind).toBe('expired')
  expect(client.query({ target, query: { kind: 'transactions' } })).toMatchObject({
    kind: 'available',
    value: [],
    coverage: { complete: false, gaps: [{ reason: 'evicted' }, { reason: 'cleared' }] }
  })
})
