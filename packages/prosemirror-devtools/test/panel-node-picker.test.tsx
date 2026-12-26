import { describe, expect, it, vi } from 'vitest'

import { startNodePicker } from '../src/panel/features/inspector/node-picker'
import { cleanups, mountPanel } from './document-fixture'
import { required } from './required'
describe('node picker', () => {
  function startPicker() {
    const { view } = mountPanel()
    const onPick = vi.fn<(pos: number, isRoot: boolean) => void>()
    const onCancel = vi.fn<() => void>()
    const stop = startNodePicker(view, { onPick, onCancel })
    cleanups.push(stop)
    const paragraphs = view.dom.querySelectorAll('p')
    return { view, onPick, onCancel, paragraphs }
  }

  function fire(target: Element, type: string): MouseEvent {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true })
    target.dispatchEvent(event)
    return event
  }

  it('swallows pointer presses inside the editor only', () => {
    const { view, paragraphs } = startPicker()
    const editorListener = vi.fn<EventListener>()
    view.dom.addEventListener('mousedown', editorListener)
    const outside = document.createElement('button')
    document.body.append(outside)
    const outsideListener = vi.fn<EventListener>()
    outside.addEventListener('mousedown', outsideListener)

    expect(fire(required(paragraphs[0]), 'mousedown').defaultPrevented).toBe(true)
    expect(editorListener).not.toHaveBeenCalled()
    fire(outside, 'mousedown')
    expect(outsideListener).toHaveBeenCalledTimes(1)
  })

  it('picks the node whose element was clicked', () => {
    const { onPick, paragraphs } = startPicker()

    fire(required(paragraphs[1]), 'click')

    expect(onPick).toHaveBeenCalledWith(35, false)
  })

  it('prefers the text leaf under the pointer', () => {
    const { view, onPick, paragraphs } = startPicker()
    view.posAtCoords = () => ({ pos: 12, inside: -1 })

    fire(required(paragraphs[0]?.querySelector('strong')), 'click')

    expect(onPick).toHaveBeenCalledWith(9, false)
  })

  it('outlines the hovered node and cancels on Escape', () => {
    const { view, onPick, onCancel, paragraphs } = startPicker()

    fire(required(paragraphs[1]), 'mousemove')
    expect(document.querySelector('[data-prosemirror-node-overlay]')?.textContent).toBe(
      'paragraph 35–40'
    )

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-prosemirror-node-overlay]')).toBeNull()

    const editorListener = vi.fn<EventListener>()
    view.dom.addEventListener('pointerdown', editorListener)
    fire(required(paragraphs[1]), 'pointerdown')
    fire(required(paragraphs[1]), 'click')
    expect(editorListener).toHaveBeenCalledTimes(1)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('is a toolbar toggle that inspects the picked node', () => {
    const panel = mountPanel()
    const toggle = required(
      panel.container.querySelector<HTMLButtonElement>('[aria-label="Pick a node in the editor"]')
    )

    toggle.click()
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    fire(required(panel.view.dom.querySelectorAll('p')[1]), 'click')

    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(panel.container.textContent).toContain('open 35')
    expect(panel.container.textContent).toContain('close 40')
  })
})
