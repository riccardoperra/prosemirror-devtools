import { baseKeymap, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import {
  attachProseMirrorDevtools,
  createProseMirrorDevtoolsDiagnostics,
  instrumentProseMirrorPlugins,
  prosemirrorDevtoolsStore,
  type DevtoolsDiagnosticsController
} from 'prosemirror-inspector'
import { keymap } from 'prosemirror-keymap'
import { wrapInList } from 'prosemirror-schema-list'
import { EditorState, Plugin, PluginKey, type Command, type Transaction } from 'prosemirror-state'
import { EditorView, type DirectEditorProps } from 'prosemirror-view'

import { createDiagnosticDemoPlugin } from './diagnostic-plugin'
import { elementBuilder, type ElementBuilder } from './dom'
import {
  disposeRegistration,
  editorSchema,
  initialDocument,
  marks,
  nodes,
  spinFor,
  staggeredLatencyMs,
  statsFor,
  type EditorStats
} from './editor'

export { createDiagnosticDemoPlugin } from './diagnostic-plugin'
export {
  disposeRegistration,
  editorSchema,
  initialDocument,
  marks,
  nodes,
  spinFor,
  staggeredLatencyMs,
  statsFor,
  type EditorStats
} from './editor'
export { createPlaygroundExtension } from './playground-extension'

const commands = {
  paragraph: setBlockType(nodes.paragraph),
  heading: setBlockType(nodes.heading, { level: 2 }),
  bold: toggleMark(marks.strong),
  italic: toggleMark(marks.em),
  bullet: wrapInList(nodes.bulletList),
  ordered: wrapInList(nodes.orderedList),
  quote: wrapIn(nodes.blockquote),
  undo,
  redo
} satisfies Record<string, Command>
const commandsByName = new Map<string, Command>(Object.entries(commands))

function isCommandActive(name: string, state: EditorState): boolean {
  const { $from } = state.selection
  const activeMarks = state.storedMarks ?? $from.marks()
  if (name === 'paragraph') return $from.parent.type === nodes.paragraph
  if (name === 'heading')
    return $from.parent.type === nodes.heading && $from.parent.attrs.level === 2
  if (name === 'bold') return marks.strong.isInSet(activeMarks) !== undefined
  if (name === 'italic') return marks.em.isInSet(activeMarks) !== undefined
  return false
}

function renderEditorCard(h: ElementBuilder, label: string) {
  const button = (command: string, text: string, title?: string) =>
    h('button', { class: 'editor-toolbar-button', 'data-command': command, title }, text)
  const group = (...buttons: HTMLButtonElement[]) =>
    h('div', { class: 'editor-toolbar-group' }, ...buttons)
  const divider = () => h('div', { class: 'editor-toolbar-divider' })
  const values = {
    words: h('strong', {}, '0'),
    characters: h('strong', {}, '0'),
    selection: h('strong', {}, '1'),
    transactions: h('strong', {}, '0')
  }
  const surface = h('div', { class: 'editor-surface' })
  const toolbar = h(
    'div',
    { class: 'editor-toolbar', role: 'toolbar', 'aria-label': `${label} formatting` },
    group(button('paragraph', 'P'), button('heading', 'H2')),
    divider(),
    group(button('bold', 'B', 'Bold (⌘B)'), button('italic', 'I', 'Italic (⌘I)')),
    divider(),
    group(button('bullet', '• List'), button('ordered', '1. List'), button('quote', 'Quote')),
    h('div', { class: 'editor-toolbar-spacer' }),
    group(button('undo', '↶', 'Undo (⌘Z)'), button('redo', '↷', 'Redo (⇧⌘Z)'))
  )
  const footer = h(
    'footer',
    { class: 'editor-card-footer', 'aria-label': 'Editor statistics' },
    h('span', {}, values.words, ' words'),
    h('span', {}, values.characters, ' chars'),
    h('span', {}, 'selection ', values.selection),
    h('span', { class: 'editor-card-transaction-count' }, values.transactions, ' tx')
  )
  const card = h('article', { class: 'editor-card' }, toolbar, surface, footer)
  const render = (stats: EditorStats) => {
    values.words.textContent = String(stats.words)
    values.characters.textContent = String(stats.characters)
    values.selection.textContent = stats.selection
    values.transactions.textContent = String(stats.transactions)
  }
  return { card, surface, toolbar, render }
}

function createEditorPlugins(options: {
  readonly instanceId: string
  readonly latency: { readonly current: boolean }
  readonly diagnostics: DevtoolsDiagnosticsController
  readonly onUpdate: (stats: EditorStats, state: EditorState) => void
}): Plugin[] {
  const statsKey = new PluginKey<EditorStats>(`demo-word-count-${options.instanceId}`)
  const slowPlugin = new Plugin({
    key: new PluginKey(`demo-latency-${options.instanceId}`),
    state: {
      init: () => ({ transactions: 0 }),
      apply: (_transaction, value: { transactions: number }) => {
        if (options.latency.current) spinFor(staggeredLatencyMs(value.transactions))
        return { transactions: value.transactions + 1 }
      }
    }
  })
  const statsPlugin = new Plugin<EditorStats>({
    key: statsKey,
    state: {
      init: (_config, state) => statsFor(state, 0),
      apply: (transaction, value) => statsFor(transaction, value.transactions + 1)
    },
    view: () => ({
      update: (editor) =>
        options.onUpdate(statsKey.getState(editor.state) ?? statsFor(editor.state, 0), editor.state)
    })
  })
  return instrumentProseMirrorPlugins(
    [
      history(),
      keymap({
        'Mod-z': undo,
        'Mod-y': redo,
        'Mod-Shift-z': redo,
        'Mod-b': commands.bold,
        'Mod-i': commands.italic
      }),
      keymap(baseKeymap),
      slowPlugin,
      statsPlugin,
      createDiagnosticDemoPlugin()
    ],
    {
      instanceId: options.instanceId,
      store: prosemirrorDevtoolsStore,
      diagnostics: options.diagnostics
    }
  )
}

export interface DemoEditorController {
  destroy(): void
  setLatencyEnabled(enabled: boolean): void
}

export function mountDemoEditor(
  container: HTMLElement,
  options: {
    instanceId: string
    label: string
    latencyEnabled?: boolean
    customDispatch?: boolean
  }
): DemoEditorController {
  const latency = { current: options.latencyEnabled ?? false }
  const ui = renderEditorCard(elementBuilder(container.ownerDocument), options.label)
  container.replaceChildren(ui.card)
  const diagnostics = createProseMirrorDevtoolsDiagnostics()
  const props: DirectEditorProps = {
    state: EditorState.create({
      schema: editorSchema,
      doc: initialDocument(),
      plugins: createEditorPlugins({
        instanceId: options.instanceId,
        latency,
        diagnostics,
        onUpdate: (stats, state) => render(stats, state)
      })
    }),
    attributes: {
      'aria-label': `${options.label} rich text editor`,
      'aria-multiline': 'true',
      'data-editor-instance': options.instanceId,
      role: 'textbox',
      spellcheck: 'true'
    }
  }
  if (options.customDispatch) {
    props.dispatchTransaction = function (this: EditorView, transaction: Transaction) {
      this.updateState(this.state.applyTransaction(transaction).state)
    }
  }
  const view = new EditorView(ui.surface, props)

  function render(stats: EditorStats, state: EditorState): void {
    ui.render(stats)
    for (const button of ui.toolbar.querySelectorAll<HTMLButtonElement>('[data-command]')) {
      const name = button.dataset.command ?? ''
      const command = commandsByName.get(name)
      if (!command) continue
      button.disabled = !command(state)
      button.setAttribute('aria-pressed', String(isCommandActive(name, state)))
    }
  }
  const onMouseDown = (event: Event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[data-command]')
        : null
    if (!button) return
    event.preventDefault()
    const name = button.dataset.command ?? 'command'
    const command = commandsByName.get(name)
    if (command && diagnostics.traceCommand(name, () => command(view.state, view.dispatch, view)))
      view.focus()
  }
  container.addEventListener('mousedown', onMouseDown)
  const registration = attachProseMirrorDevtools({
    id: options.instanceId,
    label: options.label,
    view,
    store: prosemirrorDevtoolsStore,
    performanceExtension: true,
    diagnostics
  })
  render(statsFor(view.state, 0), view.state)

  return {
    setLatencyEnabled: (enabled) => {
      latency.current = enabled
    },
    destroy: () => {
      container.removeEventListener('mousedown', onMouseDown)
      disposeRegistration(registration)
      view.destroy()
      diagnostics.dispose()
      container.replaceChildren()
    }
  }
}
