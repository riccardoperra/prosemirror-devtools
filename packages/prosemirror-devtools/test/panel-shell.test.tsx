import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, expect, it, vi } from 'vitest'

import { ProseMirrorDevtoolsPanel } from '../src'
import { createProseMirrorDevtoolsStore, type DevtoolsExtension } from '../src/core'
import { BUILTIN_PANEL_GROUPS } from '../src/panel/panel-registry'
import { activeViewTab, appendTextTransaction, createTestState, createTestView } from './helpers'
import { sectionTab, tabsIn } from './panel-tabs'
import { required } from './required'

function viewTitles(root: ParentNode, sectionTitle: string): string[] {
  return tabsIn(root, `${sectionTitle} views`).map(({ textContent }) => textContent ?? '')
}

afterEach(() => document.body.replaceChildren())

it('keeps the active editor selected when an identical label appears and disappears', () => {
  const store = createProseMirrorDevtoolsStore()
  const first = createTestView(createTestState())
  const active = createTestView(createTestState())
  const other = createTestView(createTestState())
  const removeFirst = store.register({ id: 'a', label: 'Notes', view: first })
  const removeActive = store.register({ id: 'b', label: 'Draft', view: active })
  store.setActiveInstance('b')
  const host = document.createElement('div')
  document.body.append(host)
  const dispose = render(() => <ProseMirrorDevtoolsPanel store={store} />, host)
  try {
    const select = required(
      host.querySelector<HTMLSelectElement>('select[aria-label="Active ProseMirror instance"]')
    )
    expect(select.value).toBe('b')
    const removeOther = store.register({ id: 'c', label: 'Draft', view: other })
    try {
      expect(select.value).toBe('b')
      expect(select.selectedOptions[0]?.text).toBe('Draft (b)')
      expect(select.title).toBe('Draft (b)')
    } finally {
      removeOther()
    }
    expect(select.value).toBe('b')
    expect(select.selectedOptions[0]?.text).toBe('Draft')
    expect(select.title).toBe('Draft')
  } finally {
    dispose()
    removeActive()
    removeFirst()
    for (const view of [first, active, other]) view.destroy()
  }
})

it('reacts to direct Solid panel prop updates', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const [className, setClassName] = createSignal('first-class')
  const [color, setColor] = createSignal('red')
  const dispose = render(
    () => <ProseMirrorDevtoolsPanel className={className()} style={{ color: color() }} />,
    container
  )

  try {
    const panel = container.querySelector<HTMLElement>('.pm-devtools')
    expect(panel?.classList.contains('first-class')).toBe(true)
    expect(panel?.style.color).toBe('red')

    setClassName('second-class')
    setColor('blue')
    expect(panel?.classList.contains('first-class')).toBe(false)
    expect(panel?.classList.contains('second-class')).toBe(true)
    expect(panel?.style.color).toBe('blue')
  } finally {
    dispose()
  }
})

it('supports roving tab focus and a standalone theme control', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const [embedded, setEmbedded] = createSignal(false)
  const dispose = render(
    () => <ProseMirrorDevtoolsPanel embedded={embedded()} theme="light" />,
    container
  )

  try {
    const panel = container.querySelector<HTMLElement>('.pm-devtools')
    const tabs = tabsIn(container, 'Inspector sections')
    expect(tabs).toHaveLength(BUILTIN_PANEL_GROUPS.length)
    expect(panel?.dataset.theme).toBe('light')

    tabs[0]?.focus()
    tabs[0]?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }))
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tabs[1])

    container.querySelector<HTMLButtonElement>('[aria-label="Cycle color theme"]')?.click()
    expect(panel?.dataset.theme).toBe('dark')
    expect(container.querySelector('[aria-label="Toggle density"]')).toBeNull()

    setEmbedded(true)
    expect(panel?.getAttribute('data-embedded')).toBe('true')
    expect(container.querySelector('.pm-header')?.getAttribute('data-embedded')).toBe('true')
    expect(container.querySelector('[aria-label="Active ProseMirror instance"]')).not.toBeNull()
    expect(container.querySelector('[aria-label="Cycle color theme"]')).toBeNull()
  } finally {
    dispose()
  }
})

it('supports boundary keys, wrapping and right-to-left tab navigation', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(() => <ProseMirrorDevtoolsPanel />, container)

  try {
    const tabs = tabsIn(container, 'Inspector sections')
    const first = required(tabs[0])
    const last = required(tabs.at(-1))
    const press = (key: string, options: KeyboardEventInit = {}): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key,
        ...options
      })
      document.activeElement?.dispatchEvent(event)
      return event
    }

    first.focus()
    expect(press('End').defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
    press('ArrowRight')
    expect(document.activeElement).toBe(first)
    press('ArrowLeft')
    expect(document.activeElement).toBe(last)
    press('Home')
    expect(document.activeElement).toBe(first)
    expect(press('ArrowRight', { ctrlKey: true }).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(first)

    first.style.direction = 'rtl'
    press('ArrowRight')
    expect(document.activeElement).toBe(last)
    expect(tabs.filter((tab) => tab.tabIndex === 0)).toEqual([last])
  } finally {
    dispose()
  }
})

it('keeps keyboard navigation aligned when extensions change tab positions', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const [extensions, setExtensions] = createSignal<readonly DevtoolsExtension[]>([])
  const dispose = render(() => <ProseMirrorDevtoolsPanel extensions={extensions()} />, container)

  try {
    const state = sectionTab(container, 'Document')
    setExtensions([
      {
        id: 'leading-extension',
        panels: [{ id: 'overview', title: 'Overview', order: -1, mount() {} }]
      }
    ])
    const tabs = tabsIn(container, 'Inspector sections')
    expect(tabs[1]).toBe(state)
    state.focus()
    state.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }))
    expect(document.activeElement).toBe(tabs[2])
    expect(tabs[2]?.getAttribute('aria-selected')).toBe('true')

    setExtensions([])
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Home' })
    )
    expect(document.activeElement).toBe(state)
  } finally {
    dispose()
  }
})

it('reveals a controlled active tab within its strip without stealing focus', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const [activePanel, setActivePanel] = createSignal('state')
  const dispose = render(() => <ProseMirrorDevtoolsPanel activePanel={activePanel()} />, container)

  try {
    const tabList = required(
      container.querySelector<HTMLElement>('[aria-label="Inspector sections"]')
    )
    const tabs = tabsIn(container, 'Inspector sections')
    const last = required(tabs.at(-1))
    tabList.getBoundingClientRect = () => new DOMRect(0, 0, 200, 35)
    last.getBoundingClientRect = () => new DOMRect(240, 0, 80, 35)
    required(tabs[0]).focus()

    setActivePanel('inspection-context')
    expect(tabList.scrollLeft).toBe(120)
    expect(document.activeElement).toBe(tabs[0])
    expect(last.getAttribute('aria-selected')).toBe('true')
  } finally {
    dispose()
  }
})
it('renders the history-specific inspector composition and clears its records', () => {
  const store = createProseMirrorDevtoolsStore()
  const view = createTestView(createTestState())
  const unregister = store.register({ id: 'editor', view })
  const transaction = appendTextTransaction(view.state, 'x')
  const measurement = store.beginTransaction('editor', transaction, view.state, false)
  const applied = view.state.applyTransaction(transaction)
  view.updateState(applied.state)
  store.finishTransaction(measurement, {
    stateAfter: applied.state,
    appliedTransactions: applied.transactions
  })

  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(
    () => <ProseMirrorDevtoolsPanel defaultTab="history" store={store} theme="light" />,
    container
  )

  try {
    const inspector = required(container.querySelector<HTMLElement>('.pm-dispatch-inspector'))
    expect(inspector.classList.contains('pm-scroll')).toBe(true)
    expect(inspector.querySelector('[aria-label="Plugin cost"]')).toBeNull()
    expect(inspector.querySelector('[aria-label="Transaction details"]')).not.toBeNull()
    expect(container.querySelector('.pm-history-list button[aria-pressed="true"]')).not.toBeNull()
    // The row and the header say what the dispatch did, not only that the document changed.
    expect(
      container.querySelector('.pm-history-list button[aria-pressed="true"]')?.textContent
    ).toContain('insert "x"')
    expect(inspector.querySelector('.pm-dispatch-header')?.textContent).toContain('insert "x"')
    expect(inspector.querySelector('[aria-label="Root transaction"]')?.textContent).toContain(
      'replace'
    )
    // Timings belong to Performance; the Timeline links there instead of repeating them.
    expect(inspector.textContent).not.toContain('State apply')
    Array.from(inspector.querySelectorAll<HTMLButtonElement>('.pm-dispatch-header button') ?? [])
      .find((button) => button.textContent === 'Document')
      ?.click()
    expect(activeViewTab(container)?.textContent).toBe('State')
    sectionTab(container, 'Timeline').click()
    expect(activeViewTab(container)?.textContent).toBe('Transactions')

    Array.from(container.querySelectorAll<HTMLButtonElement>('.pm-history-list button'))
      .find((button) => button.textContent === 'Clear')
      ?.click()
    expect(container.querySelector('.pm-body')?.textContent).toContain(
      'Dispatch a transaction to begin recording history.'
    )
  } finally {
    dispose()
    unregister()
    view.destroy()
  }
})

it('groups the views into sections and appends each extension panel as its own section', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const extensions: readonly DevtoolsExtension[] = [
    {
      id: 'integration',
      panels: [{ id: 'integration', title: 'Integration', requiresInstance: false, mount() {} }]
    },
    {
      id: 'webmcp',
      panels: [{ id: 'webmcp', title: 'WebMCP', order: 90, mount() {} }]
    }
  ]
  const dispose = render(() => <ProseMirrorDevtoolsPanel extensions={extensions} />, container)

  try {
    expect(tabsIn(container, 'Inspector sections').map(({ textContent }) => textContent)).toEqual([
      'Document',
      'Timeline0',
      'Snapshots',
      'Performance',
      'Plugins',
      'WebMCP',
      'Integration',
      'Context'
    ])
    expect(viewTitles(container, 'Document')).toEqual(['State', 'Selection', 'Schema'])

    sectionTab(container, 'Timeline').click()
    expect(viewTitles(container, 'Timeline')).toEqual(['Transactions', 'Events'])
    expect(activeViewTab(container)?.textContent).toBe('Transactions')
    expect(tabsIn(container, 'Document views')).toEqual([])

    for (const title of ['Snapshots', 'Performance']) {
      sectionTab(container, title).click()
      expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(1)
      expect(activeViewTab(container)).toBe(sectionTab(container, title))
    }

    sectionTab(container, 'Integration').click()
    expect(container.querySelectorAll('[role="tablist"]')).toHaveLength(1)
    expect(activeViewTab(container)?.textContent).toBe('Integration')
  } finally {
    dispose()
  }
})

it('returns to the view last used in a section', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const onActivePanelChange = vi.fn<(panelId: string) => void>()
  const dispose = render(
    () => <ProseMirrorDevtoolsPanel onActivePanelChange={onActivePanelChange} />,
    container
  )

  try {
    sectionTab(container, 'Timeline').click()
    required(
      tabsIn(container, 'Timeline views').find(({ textContent }) => textContent === 'Events')
    ).click()
    sectionTab(container, 'Plugins').click()
    expect(activeViewTab(container)?.textContent).toBe('Plugins')

    sectionTab(container, 'Timeline').click()
    expect(activeViewTab(container)?.textContent).toBe('Events')
    expect(onActivePanelChange.mock.calls.map(([id]) => id)).toEqual([
      'history',
      'events',
      'plugins',
      'events'
    ])
  } finally {
    dispose()
  }
})

it('opens the section of the default view and moves between views with the keyboard', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const onActivePanelChange = vi.fn<(panelId: string) => void>()
  const dispose = render(
    () => (
      <ProseMirrorDevtoolsPanel defaultPanel="schema" onActivePanelChange={onActivePanelChange} />
    ),
    container
  )

  try {
    expect(sectionTab(container, 'Document').getAttribute('aria-selected')).toBe('true')
    expect(activeViewTab(container)?.textContent).toBe('Schema')

    const views = tabsIn(container, 'Document views')
    required(views[2]).focus()
    required(views[2]).dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Home' }))
    expect(document.activeElement).toBe(views[0])
    expect(activeViewTab(container)?.textContent).toBe('State')
    required(views[0]).dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' })
    )
    expect(document.activeElement).toBe(views[2])
    expect(onActivePanelChange.mock.calls.map(([id]) => id)).toEqual(['state', 'schema'])
    expect(sectionTab(container, 'Document').getAttribute('aria-selected')).toBe('true')
  } finally {
    dispose()
  }
})
