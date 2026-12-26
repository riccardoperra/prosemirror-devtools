import type { EditorView } from 'prosemirror-view'

import { ensurePanelStyles } from '../../styles'

import overlay from './editor-overlay.module.css'

export function mountEditorOverlay(target: Document, kind: 'node' | 'decoration') {
  ensurePanelStyles(target)
  const layer = target.createElement('div')
  layer.setAttribute('data-prosemirror-ui', 'overlay')
  layer.setAttribute(`data-prosemirror-${kind}-overlay`, '')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646;'
  target.body.append(layer)
  return layer
}

export function markerBox(target: Document) {
  const box = target.createElement('div')
  box.className = overlay.pmOverlayBox ?? ''
  return box
}

export function markerLabel(target: Document, label: string) {
  const caption = target.createElement('span')
  caption.className = overlay.pmOverlayLabel ?? ''
  caption.textContent = label
  return caption
}

/** Clips a fixed overlay layer to the editor and its scrolling ancestors. */
export function clipToEditor(layer: HTMLElement, view: EditorView, host: Window): void {
  const clip = { left: 0, top: 0, right: host.innerWidth, bottom: host.innerHeight }
  let element: Element | null = view.dom
  while (element) {
    const style = host.getComputedStyle(element)
    const bounds = element.getBoundingClientRect()
    if (element === view.dom || /auto|scroll|hidden|clip/.test(style.overflowX)) {
      clip.left = Math.max(clip.left, bounds.left)
      clip.right = Math.min(clip.right, bounds.right)
    }
    if (element === view.dom || /auto|scroll|hidden|clip/.test(style.overflowY)) {
      clip.top = Math.max(clip.top, bounds.top)
      clip.bottom = Math.min(clip.bottom, bounds.bottom)
    }
    const root = element.getRootNode()
    element = element.parentElement ?? ('host' in root ? (root as ShadowRoot).host : null)
  }
  layer.style.setProperty(
    'clip-path',
    `inset(${Math.max(0, clip.top)}px ${Math.max(0, host.innerWidth - clip.right)}px ${Math.max(0, host.innerHeight - clip.bottom)}px ${Math.max(0, clip.left)}px)`
  )
}
