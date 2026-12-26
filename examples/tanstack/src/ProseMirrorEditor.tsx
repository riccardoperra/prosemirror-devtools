import {
  createDiagnosticDemoPlugin,
  disposeRegistration,
  editorSchema,
  initialDocument,
  marks as markTypes,
  nodes as nodeTypes,
  spinFor,
  staggeredLatencyMs,
  statsFor,
  type EditorStats
} from '@prosemirror-devtools/demo-kit'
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
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type ProseMirrorEditorProps = {
  customDispatch?: boolean
  instanceId: string
  label: string
  latencyEnabled: boolean
}

const initialStats: EditorStats = {
  characters: 0,
  words: 0,
  selection: '1',
  transactions: 0
}

function createPlugins({
  instanceId,
  latencyEnabled,
  onUpdate,
  diagnostics
}: {
  readonly instanceId: string
  readonly latencyEnabled: { readonly current: boolean }
  readonly onUpdate: (stats: EditorStats) => void
  readonly diagnostics: DevtoolsDiagnosticsController
}) {
  const slowPlugin = new Plugin<{
    enabled: boolean
    lastDurationMs: number
    transactions: number
  }>({
    key: new PluginKey(`demo-latency-${instanceId}`),
    state: {
      init: () => ({ enabled: false, lastDurationMs: 0, transactions: 0 }),
      apply: (_transaction, value) => {
        const enabled = latencyEnabled.current
        const duration = enabled ? staggeredLatencyMs(value.transactions) : 0

        if (enabled) {
          spinFor(duration)
        }

        return {
          enabled,
          lastDurationMs: duration,
          transactions: value.transactions + 1
        }
      }
    }
  })

  const statsPluginKey = new PluginKey<EditorStats>(`demo-word-count-${instanceId}`)
  const statsPlugin = new Plugin<EditorStats>({
    key: statsPluginKey,
    state: {
      init: (_config, state) => statsFor(state, 0),
      apply: (transaction, value) => statsFor(transaction, value.transactions + 1)
    },
    view: () => ({
      update: (view) => {
        const stats = statsPluginKey.getState(view.state)
        if (stats) {
          onUpdate(stats)
        }
      }
    })
  })

  const rawPlugins = [
    history(),
    keymap({
      'Mod-z': undo,
      'Mod-y': redo,
      'Mod-Shift-z': redo,
      'Mod-b': toggleMark(markTypes.strong),
      'Mod-i': toggleMark(markTypes.em)
    }),
    keymap(baseKeymap),
    slowPlugin,
    statsPlugin,
    createDiagnosticDemoPlugin()
  ]

  return instrumentProseMirrorPlugins(rawPlugins, {
    instanceId,
    store: prosemirrorDevtoolsStore,
    diagnostics
  })
}

function isMarkActive(view: EditorView, markName: 'strong' | 'em') {
  const { state } = view
  const marks = state.storedMarks ?? state.selection.$from.marks()
  return markTypes[markName].isInSet(marks) !== undefined
}

function isBlockActive(view: EditorView, block: 'paragraph' | 'heading') {
  const { $from } = view.state.selection

  if (block === 'heading') {
    return $from.parent.type === nodeTypes.heading && $from.parent.attrs.level === 2
  }

  return $from.parent.type === nodeTypes.paragraph
}

type ToolbarButtonProps = {
  active?: boolean
  command: Command
  disabled?: boolean
  label: string
  onRun: (command: Command, name: string) => void
  shortcut?: string
}

function ToolbarButton({
  active,
  command,
  disabled = false,
  label,
  onRun,
  shortcut
}: ToolbarButtonProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className="editor-toolbar-button"
      disabled={disabled}
      onClick={() => onRun(command, label)}
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      title={shortcut ? `${label} (${shortcut})` : label}
      type="button"
    >
      {label}
    </button>
  )
}

const paragraph = setBlockType(nodeTypes.paragraph)
const heading = setBlockType(nodeTypes.heading, { level: 2 })
const bold = toggleMark(markTypes.strong)
const italic = toggleMark(markTypes.em)
const bulletList = wrapInList(nodeTypes.bulletList)
const orderedList = wrapInList(nodeTypes.orderedList)
const quote = wrapIn(nodeTypes.blockquote)

type EditorToolbarProps = {
  canRun: (command: Command) => boolean
  editorView: EditorView | null
  label: string
  onRun: (command: Command, name: string) => void
}

function EditorToolbar({ canRun, editorView, label, onRun: run }: EditorToolbarProps) {
  return (
    <div className="editor-toolbar" role="toolbar" aria-label={`${label} formatting`}>
      <div className="editor-toolbar-group">
        <ToolbarButton
          active={editorView ? isBlockActive(editorView, 'paragraph') : false}
          command={paragraph}
          disabled={!canRun(paragraph)}
          label="P"
          onRun={run}
        />
        <ToolbarButton
          active={editorView ? isBlockActive(editorView, 'heading') : false}
          command={heading}
          disabled={!canRun(heading)}
          label="H2"
          onRun={run}
        />
      </div>
      <div className="editor-toolbar-divider" />
      <div className="editor-toolbar-group">
        <ToolbarButton
          active={editorView ? isMarkActive(editorView, 'strong') : false}
          command={bold}
          disabled={!canRun(bold)}
          label="B"
          onRun={run}
          shortcut="⌘B"
        />
        <ToolbarButton
          active={editorView ? isMarkActive(editorView, 'em') : false}
          command={italic}
          disabled={!canRun(italic)}
          label="I"
          onRun={run}
          shortcut="⌘I"
        />
      </div>
      <div className="editor-toolbar-divider" />
      <div className="editor-toolbar-group">
        <ToolbarButton
          command={bulletList}
          disabled={!canRun(bulletList)}
          label="• List"
          onRun={run}
        />
        <ToolbarButton
          command={orderedList}
          disabled={!canRun(orderedList)}
          label="1. List"
          onRun={run}
        />
        <ToolbarButton command={quote} disabled={!canRun(quote)} label="Quote" onRun={run} />
      </div>
      <div className="editor-toolbar-spacer" />
      <div className="editor-toolbar-group">
        <ToolbarButton
          command={undo}
          disabled={!canRun(undo)}
          label="↶"
          onRun={run}
          shortcut="⌘Z"
        />
        <ToolbarButton
          command={redo}
          disabled={!canRun(redo)}
          label="↷"
          onRun={run}
          shortcut="⇧⌘Z"
        />
      </div>
    </div>
  )
}

export function ProseMirrorEditor({
  customDispatch = false,
  instanceId,
  label,
  latencyEnabled
}: ProseMirrorEditorProps) {
  const editorHostRef = useRef<HTMLDivElement>(null)
  const latencyEnabledRef = useRef(latencyEnabled)
  const diagnosticsRef = useRef<DevtoolsDiagnosticsController | null>(null)
  const [editorView, setEditorView] = useState<EditorView | null>(null)
  const [stats, setStats] = useState<EditorStats>(initialStats)

  useLayoutEffect(() => {
    latencyEnabledRef.current = latencyEnabled
  }, [latencyEnabled])

  useEffect(() => {
    const host = editorHostRef.current
    if (!host) {
      return
    }

    const diagnostics = createProseMirrorDevtoolsDiagnostics()
    diagnosticsRef.current = diagnostics
    const state = EditorState.create({
      schema: editorSchema,
      doc: initialDocument(),
      plugins: createPlugins({
        instanceId,
        latencyEnabled: latencyEnabledRef,
        onUpdate: setStats,
        diagnostics
      })
    })

    const props: DirectEditorProps = {
      state,
      attributes: {
        'aria-label': `${label} rich text editor`,
        'aria-multiline': 'true',
        'data-editor-instance': instanceId,
        role: 'textbox',
        spellcheck: 'true'
      }
    }
    if (customDispatch) {
      props.dispatchTransaction = function (this: EditorView, transaction: Transaction) {
        const applied = this.state.applyTransaction(transaction)
        this.updateState(applied.state)
      }
    }
    const view = new EditorView(host, props)

    const registration: unknown = attachProseMirrorDevtools({
      id: instanceId,
      label,
      view,
      store: prosemirrorDevtoolsStore,
      performanceExtension: true,
      diagnostics
    })

    setEditorView(view)
    setStats(statsFor(view.state, 0))

    return () => {
      disposeRegistration(registration)
      view.destroy()
      diagnostics.dispose()
      diagnosticsRef.current = null
      setEditorView(null)
    }
  }, [customDispatch, instanceId, label])

  const run = (command: Command, name: string) => {
    if (!editorView) {
      return
    }

    const invoke = () => command(editorView.state, editorView.dispatch, editorView)
    const result = diagnosticsRef.current
      ? diagnosticsRef.current.traceCommand(name, invoke)
      : invoke()
    if (result) {
      editorView.focus()
    }
  }

  const canRun = (command: Command) => (editorView ? command(editorView.state) : false)

  return (
    <article className="editor-card">
      <EditorToolbar canRun={canRun} editorView={editorView} label={label} onRun={run} />

      <div className="editor-surface" ref={editorHostRef} />

      <footer className="editor-card-footer" aria-label="Editor statistics">
        <span>
          <strong>{stats.words}</strong> words
        </span>
        <span>
          <strong>{stats.characters}</strong> chars
        </span>
        <span>
          selection <strong>{stats.selection}</strong>
        </span>
        <span className="editor-card-transaction-count">
          <strong>{stats.transactions}</strong> tx
        </span>
      </footer>
    </article>
  )
}
