import { Plugin } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view'
import { afterEach, expect, it, vi } from 'vitest'

import {
  createProseMirrorDevtoolsDiagnostics,
  createProseMirrorDevtoolsSession,
  createProseMirrorDevtoolsStore,
  instrumentProseMirrorPlugins
} from '../src/core'
import { createTestState, createTestView } from './helpers'
import { required } from './required'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('traces handler and command nesting with dispatches without retaining input payloads', () => {
  const store = createProseMirrorDevtoolsStore()
  const session = createProseMirrorDevtoolsSession({
    id: 'editor',
    store,
    diagnostics: true,
    performanceMarks: false
  })
  const diagnostics = required(session.diagnostics)
  const handler = vi.fn<(this: unknown, view: EditorView) => boolean>(function (
    this: unknown,
    view: EditorView
  ) {
    return diagnostics.traceCommand('Insert content', () => {
      view.dispatch(view.state.tr.insertText('secret text'))
      return true
    })
  })
  const original = new Plugin({ props: { handleKeyDown: handler } })
  const [wrapped] = session.instrumentPlugins([original])
  const view = createTestView(createTestState({ text: '', plugins: [required(wrapped)] }))
  session.attach(view)
  const listener = vi.fn<() => void>()
  diagnostics.subscribe(listener)
  const event = new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true })

  expect(required(wrapped).props.handleKeyDown?.call(required(wrapped), view, event)).toBe(true)
  expect(handler).toHaveBeenCalledOnce()
  expect(handler.mock.contexts[0]).toBe(original)
  expect(store.getInstance('editor')?.diagnostics).toBe(diagnostics)
  expect(diagnostics.getSnapshot().events).toMatchObject([
    {
      id: 1,
      parentId: null,
      name: 'handleKeyDown',
      kind: 'prop',
      handled: true,
      dispatches: [{ instanceId: 'editor', id: 1 }]
    },
    {
      id: 2,
      parentId: 1,
      name: 'Insert content',
      kind: 'command',
      handled: true,
      dispatches: [{ instanceId: 'editor', id: 1 }]
    }
  ])
  expect(diagnostics.getSnapshot().events[0]?.metadata).toMatchObject({
    type: 'keydown',
    code: 'KeyS',
    ctrlKey: true
  })
  expect(diagnostics.getSnapshot().events[0]?.metadata).not.toHaveProperty('key')
  expect(JSON.stringify(diagnostics.getSnapshot())).not.toContain('secret text')
  expect(listener).toHaveBeenCalled()
  session.dispose()
  view.destroy()
})

it('runs void DOM handlers once and publishes events without a transaction', () => {
  const diagnostics = createProseMirrorDevtoolsDiagnostics()
  const store = createProseMirrorDevtoolsStore()
  const handler = vi.fn<() => undefined>(() => undefined)
  const [wrapped] = instrumentProseMirrorPlugins(
    [new Plugin({ props: { handleDOMEvents: { paste: handler } } })],
    { instanceId: 'editor', store, diagnostics }
  )
  const listener = vi.fn<() => void>()
  diagnostics.subscribe(listener)
  const view = { state: createTestState() } as EditorView

  expect(
    required(wrapped?.props.handleDOMEvents?.paste).call(required(wrapped), view, {
      type: 'paste',
      clipboardData: { text: 'private' },
      data: 'private'
    } as unknown as ClipboardEvent)
  ).toBeUndefined()
  expect(handler).toHaveBeenCalledOnce()
  expect(listener).toHaveBeenCalledOnce()
  expect(diagnostics.getSnapshot().events[0]).toMatchObject({
    kind: 'dom-event',
    name: 'paste',
    handled: null,
    metadata: { type: 'paste' }
  })
  diagnostics.dispose()
})

it('bounds event capture, preserves thrown values, and stops recording after disposal', () => {
  const diagnostics = createProseMirrorDevtoolsDiagnostics({ limit: 2 })
  diagnostics.traceCommand('First', () => false)
  diagnostics.traceCommand('Second', () => true)
  let caught: unknown = 'not thrown'
  try {
    diagnostics.traceCommand('Throw', () => {
      throw undefined
    })
  } catch (error) {
    caught = error
  }
  expect(caught).toBeUndefined()
  expect(
    diagnostics.getSnapshot().events.map(({ id, name, error }) => ({ id, name, error }))
  ).toEqual([
    { id: 2, name: 'Second', error: null },
    { id: 3, name: 'Throw', error: 'undefined' }
  ])
  diagnostics.clearEvents()
  expect(diagnostics.getSnapshot().events).toEqual([])
  diagnostics.dispose()
  const run = vi.fn<() => string>(() => 'still works')
  expect(diagnostics.traceCommand('Disabled', run)).toBe('still works')
  expect(run).toHaveBeenCalledOnce()
  expect(diagnostics.getSnapshot().events).toEqual([])
})

it('applies the same retention limits when reconfiguring an active diagnostics controller', () => {
  const diagnostics = createProseMirrorDevtoolsDiagnostics({ limit: 2 })
  diagnostics.traceCommand('First', () => true)
  diagnostics.traceCommand('Second', () => true)
  diagnostics.configureBudgets?.({ events: 0, decorations: -1, nodeViews: 2.5 })
  expect(diagnostics.getSnapshot().events.map((event) => event.name)).toEqual(['Second'])
  expect(diagnostics.getBudgets?.()).toEqual({ events: 1, decorations: 1, nodeViews: 2 })

  diagnostics.traceCommand('Third', () => true)
  const { events, retention } = diagnostics.getSnapshot()
  expect(events.map((event) => event.name)).toEqual(['Third'])
  expect(retention?.events).toEqual({ observed: 3, discarded: 2, firstRetainedId: 3 })
  diagnostics.dispose()
})

it('captures actual decoration results once, normalizes kinds, and detects stale documents', () => {
  const store = createProseMirrorDevtoolsStore()
  const diagnostics = createProseMirrorDevtoolsDiagnostics()
  const state = createTestState({ text: 'word' })
  const dangerous = vi.fn<() => never>(() => {
    throw new Error('must not execute')
  })
  const spec = Object.defineProperty({ id: 'highlight' }, 'hidden', {
    enumerable: true,
    get: dangerous
  })
  const set = DecorationSet.create(state.doc, [
    Decoration.inline(1, 3, { class: 'highlight' }, spec),
    Decoration.node(0, required(state.doc.firstChild).nodeSize, { class: 'paragraph' }),
    Decoration.widget(2, () => document.createElement('span'), { key: 'widget' })
  ])
  const decorations = vi.fn<() => DecorationSet>(() => set)
  const [wrapped] = instrumentProseMirrorPlugins([new Plugin({ props: { decorations } })], {
    instanceId: 'editor',
    store,
    diagnostics
  })
  expect(required(wrapped).props.decorations?.call(required(wrapped), state)).toBe(set)
  expect(decorations).toHaveBeenCalledOnce()
  const captured = required(diagnostics.getSnapshot().decorations[0])
  expect(captured.stale).toBe(false)
  expect(captured.ranges.map(({ kind }) => kind).sort()).toEqual(['inline', 'node', 'widget'])
  expect(dangerous).not.toHaveBeenCalled()

  diagnostics.traceCommand('Unrelated', () => true)
  expect(diagnostics.getSnapshot().decorations[0]).toBe(captured)
  expect(decorations).toHaveBeenCalledOnce()
  const nextState = state.apply(state.tr.insertText('next'))
  const view = createTestView(nextState)
  const session = createProseMirrorDevtoolsSession({ id: 'editor', store, diagnostics })
  session.attach(view)
  expect(diagnostics.getSnapshot().decorations[0]?.stale).toBe(true)
  session.dispose()
  view.destroy()
  diagnostics.dispose()
})

it('tracks class NodeView lifecycle and positions and supplies missing destroy cleanup', () => {
  const diagnostics = createProseMirrorDevtoolsDiagnostics({ limit: 2 })
  const store = createProseMirrorDevtoolsStore()
  let position = 0
  class ParagraphView implements NodeView {
    readonly #dom = document.createElement('p')
    get dom() {
      return this.#dom
    }
    update() {
      return true
    }
  }
  const instance = new ParagraphView()
  const factory = vi.fn<() => NodeView>(() => instance)
  const [wrapped] = instrumentProseMirrorPlugins(
    [new Plugin({ props: { nodeViews: { paragraph: factory } } })],
    { instanceId: 'editor', store, diagnostics }
  )
  const view = { state: createTestState({ text: 'word' }) } as EditorView
  const node = required(view.state.doc.firstChild)
  const result = required(wrapped?.props.nodeViews?.paragraph)(
    node,
    view,
    () => position,
    [],
    DecorationSet.empty
  )
  expect(result.dom).toBe(instance.dom)
  expect(factory).toHaveBeenCalledOnce()
  expect(diagnostics.getSnapshot().nodeViews[0]).toMatchObject({
    nodeType: 'paragraph',
    position: 0,
    updates: 0,
    destroys: 0,
    destroyed: false
  })
  position = 7
  expect(result.update?.(node, [], DecorationSet.empty)).toBe(true)
  expect(diagnostics.getSnapshot().nodeViews[0]).toMatchObject({ position: 7, updates: 1 })
  const current = diagnostics.getSnapshot().nodeViews[0]
  diagnostics.traceCommand('Unrelated', () => true)
  expect(diagnostics.getSnapshot().nodeViews[0]).toBe(current)
  diagnostics.clearNodeViews()
  expect(diagnostics.getSnapshot().nodeViews[0]).toMatchObject({
    position: 7,
    updates: 0,
    destroyed: false
  })
  result.update?.(node, [], DecorationSet.empty)
  expect(diagnostics.getSnapshot().nodeViews[0]?.updates).toBe(1)
  result.destroy?.()
  expect(diagnostics.getSnapshot().nodeViews[0]).toMatchObject({
    destroyed: true,
    destroys: 1,
    position: null
  })
  diagnostics.clearNodeViews()
  expect(diagnostics.getSnapshot().nodeViews).toEqual([])
  diagnostics.dispose()
})

it('isolates wrappers by diagnostics identity and disables stale session callbacks', () => {
  const store = createProseMirrorDevtoolsStore()
  const first = createProseMirrorDevtoolsDiagnostics()
  const second = createProseMirrorDevtoolsDiagnostics()
  const original = new Plugin({ props: { handleKeyDown: () => true } })
  const [one] = instrumentProseMirrorPlugins([original], {
    instanceId: 'editor',
    store,
    diagnostics: first
  })
  const [two] = instrumentProseMirrorPlugins([original], {
    instanceId: 'editor',
    store,
    diagnostics: second
  })
  expect(one).not.toBe(two)
  const session = createProseMirrorDevtoolsSession({ id: 'session', store, diagnostics: first })
  const [stale] = session.instrumentPlugins([original])
  session.dispose()
  expect(
    required(stale).props.handleKeyDown?.call(
      required(stale),
      { state: createTestState() } as EditorView,
      new KeyboardEvent('keydown')
    )
  ).toBe(true)
  expect(first.getSnapshot().events).toEqual([])
  first.traceCommand('Caller-owned', () => true)
  expect(first.getSnapshot().events).toHaveLength(1)
  first.dispose()
  second.dispose()
})
