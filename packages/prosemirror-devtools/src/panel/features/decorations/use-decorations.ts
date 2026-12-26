import type { Node as ProseMirrorNode } from 'prosemirror-model'
import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js'

import type {
  DevtoolsDecorationSource,
  DevtoolsDiagnosticsSnapshot
} from '../../../core/diagnostics'
import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { readInstanceState } from '../../store/instance-state'
import { collectDecorationRows } from './decoration-list'
import { mountDecorationOverlay } from './decoration-overlay'

const PAGE_SIZE = 100

function sameItems<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index])
}
export function useDecorations(instance: () => RegisteredProseMirrorInstance) {
  const diagnostics = createMemo(() => instance().diagnostics)
  const [snapshot, setSnapshot] = createSignal<DevtoolsDiagnosticsSnapshot>()
  const [mode, setMode] = createSignal<'decorations' | 'nodeViews'>('decorations')
  const [plugin, setPlugin] = createSignal('')
  const [kind, setKind] = createSignal('all')
  const [visibleCount, setVisibleCount] = createSignal(PAGE_SIZE)
  const [rangeId, setRangeId] = createSignal<string>()
  const [nodeViewId, setNodeViewId] = createSignal<number>()
  const [overlay, setOverlay] = createSignal(false)
  const [overlayError, setOverlayError] = createSignal<string>()
  let overlayDocument: ProseMirrorNode | undefined

  createEffect(() => {
    const controller = diagnostics()
    if (!controller) {
      setSnapshot(undefined)
      return
    }
    const update = (): void => {
      setSnapshot(controller.getSnapshot())
    }
    const unsubscribe = controller.subscribe(update)
    update()
    onCleanup(unsubscribe)
  })

  const sources = createMemo(() => snapshot()?.decorations ?? [], undefined, { equals: sameItems })
  const currentDocument = createMemo(() => readInstanceState(instance()).doc)
  const observedDocuments = new WeakMap<DevtoolsDecorationSource['ranges'], ProseMirrorNode>()
  const currentSources = createMemo(
    () => {
      const doc = currentDocument()
      return sources().map((source) => {
        if (!source.stale && !observedDocuments.has(source.ranges))
          observedDocuments.set(source.ranges, doc)
        return source.stale || observedDocuments.get(source.ranges) === doc
          ? source
          : { ...source, stale: true }
      })
    },
    undefined,
    { equals: sameItems }
  )
  const observedNodeViews = createMemo(() => snapshot()?.nodeViews ?? [], undefined, {
    equals: sameItems
  })

  const plugins = createMemo(() => {
    const labels = new Map<string, string>()
    for (const source of sources()) labels.set(source.pluginKey, source.pluginLabel)
    for (const nodeView of observedNodeViews()) labels.set(nodeView.pluginKey, nodeView.pluginLabel)
    return [...labels].sort((left, right) => left[1].localeCompare(right[1]))
  })
  const rangeList = createMemo(() =>
    collectDecorationRows(currentSources(), {
      plugin: plugin(),
      kind: kind(),
      limit: visibleCount()
    })
  )
  const nodeViews = createMemo(() =>
    observedNodeViews().filter((nodeView) => !plugin() || nodeView.pluginKey === plugin())
  )
  const selectedRange = createMemo(
    () => rangeList().rows.find(({ id }) => id === rangeId()) ?? rangeList().rows[0]
  )
  const selectedNodeView = createMemo(
    () => nodeViews().find(({ id }) => id === nodeViewId()) ?? nodeViews()[0]
  )
  const visibleNodeViews = createMemo(() => nodeViews().slice(0, visibleCount()))
  const totalRows = (): number =>
    mode() === 'decorations' ? rangeList().total : nodeViews().length
  const counts = createMemo(() =>
    nodeViews().reduce(
      (totals, item) => ({
        live: totals.live + Number(!item.destroyed),
        updates: totals.updates + item.updates,
        destroys: totals.destroys + item.destroys
      }),
      { live: 0, updates: 0, destroys: 0 }
    )
  )

  const resetOverlay = (): void => {
    setOverlay(false)
    setOverlayError(undefined)
    overlayDocument = undefined
  }
  const resetList = (): void => {
    setVisibleCount(PAGE_SIZE)
    resetOverlay()
  }

  createEffect(() => {
    const selected = selectedRange()
    const view = instance().view
    const doc = currentDocument()
    if (!overlay() || mode() !== 'decorations' || !selected) return
    if (selected.source.stale || doc !== overlayDocument || view.state.doc !== doc) {
      resetOverlay()
      return
    }
    const cleanup = mountDecorationOverlay(view, selected.range, () => {
      setOverlay(false)
      setOverlayError('This position is no longer available in the editor.')
    })
    onCleanup(cleanup)
  })

  const toggleOverlay = (): void => {
    if (overlay()) return resetOverlay()
    if (instance().view.state.doc !== currentDocument()) return
    overlayDocument = currentDocument()
    setOverlayError(undefined)
    setOverlay(true)
  }
  const showMore = (): void => {
    setVisibleCount((count) => count + PAGE_SIZE)
  }
  const emptyMessage = (): string => {
    if (plugin() || kind() !== 'all') return 'No observations match these filters.'
    if (mode() === 'decorations')
      return 'No decorations observed yet. Interact with an editor using instrumented decoration plugins.'
    return 'No NodeViews observed yet. Instrument plugins before creating the editor to capture NodeView creation.'
  }
  return {
    diagnostics,
    mode,
    setMode,
    plugin,
    setPlugin,
    kind,
    setKind,
    visibleCount,
    setRangeId,
    setNodeViewId,
    overlay,
    overlayError,
    plugins,
    rangeList,
    nodeViews,
    selectedRange,
    selectedNodeView,
    visibleNodeViews,
    totalRows,
    counts,
    resetOverlay,
    resetList,
    toggleOverlay,
    showMore,
    emptyMessage
  }
}
