import type { EditorView } from 'prosemirror-view'

import {
  clipToEditor,
  mountEditorOverlay,
  markerLabel,
  markerBox
} from '../inspector/editor-overlay'

export interface DecorationOverlayRange {
  from: number
  to: number
  kind: 'inline' | 'node' | 'widget'
}

type Rect = { left: number; right: number; top: number; bottom: number }

function drawRange(
  view: EditorView,
  range: DecorationOverlayRange,
  draw: (rect: Rect, label?: string) => void
) {
  if (range.kind === 'node') {
    const node = view.nodeDOM(range.from)
    const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement
    if (element) {
      draw(element.getBoundingClientRect(), `${range.from}–${range.to}`)
      return
    }
  }
  const from = view.coordsAtPos(range.from, 1)
  const to = range.from === range.to ? from : view.coordsAtPos(range.to, -1)
  if (range.from !== range.to && Math.abs(from.top - to.top) < 2) {
    draw(
      {
        left: Math.min(from.left, to.left),
        right: Math.max(from.right, to.right),
        top: Math.min(from.top, to.top),
        bottom: Math.max(from.bottom, to.bottom)
      },
      `${range.kind} ${range.from}–${range.to}`
    )
    draw({ ...from, right: from.left + 2 })
    draw({ ...to, right: to.left + 2 })
    return
  }
  draw({ ...from, right: from.left + 2 }, `${range.kind} ${range.from}`)
  if (range.from !== range.to) draw({ ...to, right: to.left + 2 }, `to ${range.to}`)
}

/** Draws observed positions in the editor's document without modifying its content. */
export function mountDecorationOverlay(
  view: EditorView,
  range: DecorationOverlayRange,
  onUnavailable: () => void = () => {}
): () => void {
  const observedDocument = view.state.doc
  const target = view.dom.ownerDocument
  const host = target.defaultView
  if (!host) return () => {}

  const layer = mountEditorOverlay(target, 'decoration')
  let disposed = false
  let frame: number | undefined

  const draw = (rect: Rect, label?: string): void => {
    if (![rect.left, rect.right, rect.top, rect.bottom].every(Number.isFinite)) return
    const marker = markerBox(target)
    marker.style.left = `${rect.left}px`
    marker.style.top = `${rect.top}px`
    marker.style.width = `${Math.max(2, rect.right - rect.left)}px`
    marker.style.height = `${Math.max(2, rect.bottom - rect.top)}px`
    if (label) marker.append(markerLabel(target, label))
    layer.append(marker)
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    if (frame !== undefined) host.cancelAnimationFrame(frame)
    target.removeEventListener('scroll', schedule, true)
    host.removeEventListener('resize', schedule)
    observer?.disconnect()
    layer.remove()
  }

  const update = (): void => {
    frame = undefined
    if (disposed) return
    if (view.isDestroyed || !view.dom.isConnected || view.state.doc !== observedDocument) {
      dispose()
      onUnavailable()
      return
    }
    layer.replaceChildren()
    try {
      clipToEditor(layer, view, host)
      if (range.from < 0 || range.to < range.from || range.to > observedDocument.content.size) {
        throw new RangeError('Decoration positions are outside the observed document.')
      }
      drawRange(view, range, draw)
    } catch {
      dispose()
      onUnavailable()
    }
  }

  const schedule = (): void => {
    if (!disposed && frame === undefined) frame = host.requestAnimationFrame(update)
  }

  const observer = host.ResizeObserver ? new host.ResizeObserver(schedule) : undefined
  observer?.observe(view.dom)
  target.addEventListener('scroll', schedule, true)
  host.addEventListener('resize', schedule)
  update()
  return dispose
}
