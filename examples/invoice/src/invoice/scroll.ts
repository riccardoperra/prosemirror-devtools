import { NodeSelection } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

import type { SpotlightRange } from './plugins/spotlight'

const stickyTopBarHeight = 80
const bottomGutter = 24

/**
 * ProseMirror scrolls to the DOM selection, which an unfocused editor does not have. Focusing it
 * instead would swallow ⌘⇧D, which TanStack Devtools ignores inside editable elements.
 */
export function scrollUnfocusedSelectionIntoView(view: EditorView): void {
  const { selection } = view.state
  const node = selection instanceof NodeSelection ? view.nodeDOM(selection.from) : null
  const rect =
    node instanceof HTMLElement ? node.getBoundingClientRect() : view.coordsAtPos(selection.head)
  if (rect.top >= stickyTopBarHeight && rect.bottom <= window.innerHeight - bottomGutter) return
  window.scrollBy({ top: rect.top - window.innerHeight / 3 })
}

/** Smooth scrolling across a 2,000-row invoice takes seconds, so far jumps skip to one screen away. */
export function scrollToSpotlight(view: EditorView, spotlight: SpotlightRange): void {
  const element = view.dom.querySelector(
    spotlight.kind === 'node' ? '.is-spotlit' : '.spotlight-text'
  )
  if (!element) return
  const distance = element.getBoundingClientRect().top
  const tooFarToScrollSmoothly = Math.abs(distance) > 2 * window.innerHeight
  if (tooFarToScrollSmoothly) {
    window.scrollBy(0, distance - Math.sign(distance) * window.innerHeight)
  }
  element.scrollIntoView({
    behavior: 'smooth',
    block: spotlight.kind === 'node' ? 'start' : 'center'
  })
}
