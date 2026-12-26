import type { JSX } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EmptyState, NoInstancesState } from '../src/panel/ui/empty-state'
import {
  defaultPrimaryWidth,
  DIVIDER_SIZE,
  MIN_DETAIL,
  MIN_PRIMARY,
  MAX_PRIMARY,
  ResizableSplit
} from '../src/panel/ui/resizable-split'
import { required } from './required'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

function mount(component: () => JSX.Element) {
  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(component, container)
  return { container, dispose }
}

describe('EmptyState', () => {
  it('renders one centered message with optional detail and action', () => {
    const { container, dispose } = mount(() => (
      <EmptyState
        action={
          <button class="pm-button" type="button">
            Save current
          </button>
        }
        detail="Save the document to compare it later."
      >
        No checkpoints yet.
      </EmptyState>
    ))
    try {
      const root = container.querySelector('.pm-empty-state')
      expect(root).not.toBeNull()
      expect(root?.getAttribute('role')).toBeNull()
      expect(root?.querySelector('.pm-empty-state-text')?.textContent).toBe('No checkpoints yet.')
      expect(root?.querySelector('.pm-empty-state-detail')?.textContent).toBe(
        'Save the document to compare it later.'
      )
      expect(root?.querySelector('.pm-empty-state-action button')?.textContent).toBe('Save current')
    } finally {
      dispose()
    }
  })

  it('omits the detail and action and announces loading states', () => {
    const { container, dispose } = mount(() => (
      <EmptyState role="status">Loading performance tools…</EmptyState>
    ))
    try {
      const root = container.querySelector('.pm-empty-state')
      expect(root?.getAttribute('role')).toBe('status')
      expect(root?.textContent).toBe('Loading performance tools…')
      expect(root?.querySelector('.pm-empty-state-detail')).toBeNull()
      expect(root?.querySelector('.pm-empty-state-action')).toBeNull()
    } finally {
      dispose()
    }
  })

  it('builds the no-instances screen on the shared component', () => {
    const { container, dispose } = mount(() => <NoInstancesState />)
    try {
      const root = container.querySelector('.pm-empty-state')
      expect(root?.querySelector('.pm-empty-mark')?.getAttribute('aria-hidden')).toBe('true')
      expect(root?.querySelector('.pm-empty-state-text')?.textContent).toBe(
        'No ProseMirror instances are registered.'
      )
      expect(root?.querySelector('.pm-empty-state-detail')?.textContent).toBe(
        'Call attachProseMirrorDevtools({ view, id }).'
      )
    } finally {
      dispose()
    }
  })
})

describe('ResizableSplit', () => {
  it('starts the sidebar at 360px and reserves room for the detail pane', () => {
    expect(defaultPrimaryWidth(1000)).toBe(360)
    expect(defaultPrimaryWidth(1280)).toBe(360)
    expect(defaultPrimaryWidth(300)).toBe(MIN_PRIMARY)
    expect(defaultPrimaryWidth(450)).toBe(MIN_PRIMARY)
    for (const width of [MIN_PRIMARY + MIN_DETAIL + DIVIDER_SIZE, 600, 640, 800]) {
      expect(width - defaultPrimaryWidth(width) - DIVIDER_SIZE).toBeGreaterThanOrEqual(MIN_DETAIL)
    }
  })

  it('exposes the sidebar width and enforces the keyboard limits', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    const { container, dispose } = mount(() => (
      <ResizableSplit label="Test list width">
        <div>List</div>
        <div>Detail</div>
      </ResizableSplit>
    ))
    try {
      const split = required(container.querySelector<HTMLElement>('.pm-split'))
      const divider = required(container.querySelector<HTMLElement>('[role="separator"]'))
      expect(split.style.getPropertyValue('--pm-split-width')).toBe('360px')
      expect(divider.getAttribute('aria-valuenow')).toBe('360')

      divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(split.style.getPropertyValue('--pm-split-width')).toBe('384px')
      expect(divider.getAttribute('aria-valuenow')).toBe('384')

      divider.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })
      )
      expect(divider.getAttribute('aria-valuenow')).toBe(String(MAX_PRIMARY))
      divider.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true })
      )
      expect(divider.getAttribute('aria-valuenow')).toBe(String(MIN_PRIMARY))

      divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      expect(divider.getAttribute('aria-valuenow')).toBe(String(MAX_PRIMARY))
      divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
      expect(split.style.getPropertyValue('--pm-split-width')).toBe(`${MIN_PRIMARY}px`)
    } finally {
      dispose()
    }
  })
})
