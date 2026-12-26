import { afterEach, describe, expect, it, vi } from 'vitest'

import { createProseMirrorDevtoolsStore } from '../src/core'
import { mountProseMirrorDevtools as mountInProduction } from '../src/production/standalone'
import { mountProseMirrorDevtools } from '../src/standalone'
import { activeViewTab, createTestView } from './helpers'
import { required } from './required'

afterEach(() => {
  vi.unstubAllEnvs()
  document.body.replaceChildren()
})

describe('standalone mount', () => {
  it('handles panel controls in the document that owns each mount', () => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const target = required(frame.contentDocument)
    const store = createProseMirrorDevtoolsStore()
    const view = createTestView()
    const unregister = store.register({ id: 'embedded', view })
    const hosts = [target.createElement('div'), target.createElement('div')]
    target.body.append(...hosts)
    const mounts = hosts.map((host) => mountInProduction(host, { store, theme: 'light' }))
    try {
      for (const host of hosts) {
        const root = required(host.querySelector('[data-prosemirror-ui]'))
        const toggle = required(
          host.querySelector<HTMLButtonElement>('[aria-label="Cycle color theme"]')
        )
        expect(root.getAttribute('data-cui-theme')).toBe('light')
        toggle.click()
        expect(root.getAttribute('data-cui-theme')).toBe('dark')
      }
    } finally {
      for (const panel of mounts) panel.unmount()
      unregister()
      view.destroy()
    }
  })

  it('mounts, updates, and unmounts the shared panel without a framework host', () => {
    vi.stubEnv('NODE_ENV', 'development')
    const store = createProseMirrorDevtoolsStore()
    const view = createTestView()
    const unregister = store.register({ id: 'standalone', view })
    const container = document.createElement('div')
    document.body.append(container)
    const panel = mountProseMirrorDevtools(container, {
      store,
      theme: 'light',
      defaultPanel: 'selection'
    })
    try {
      const root = container.querySelector('.pm-devtools')
      expect(root?.getAttribute('data-embedded')).toBeNull()
      expect(activeViewTab(container)?.textContent).toBe('Selection')
      panel.update({ store, theme: 'dark', defaultPanel: 'state', className: 'updated' })
      expect(container.querySelector('.pm-devtools')).toBe(root)
      expect(root?.getAttribute('data-theme')).toBe('dark')
      expect(root?.classList.contains('updated')).toBe(true)
      expect(activeViewTab(container)?.textContent).toBe('Selection')
      panel.unmount()
      expect(container.childElementCount).toBe(0)
      panel.unmount()
      expect(() => panel.update({ store })).toThrow('not mounted')
    } finally {
      panel.unmount()
      unregister()
      view.destroy()
    }
  })

  it.each(['production', 'test'])('is inactive in %s', (environment) => {
    vi.stubEnv('NODE_ENV', environment)
    const container = document.createElement('div')
    const existing = document.createElement('span')
    container.append(existing)
    const panel = mountProseMirrorDevtools(container)
    panel.update({ theme: 'dark' })
    panel.unmount()
    expect(container.children).toHaveLength(1)
    expect(container.firstElementChild).toBe(existing)
  })

  it('mounts in production through the production entry', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const container = document.createElement('div')
    document.body.append(container)
    const panel = mountInProduction(container, { store: createProseMirrorDevtoolsStore() })
    expect(container.querySelector('.pm-devtools')).not.toBeNull()
    panel.unmount()
    expect(container.childElementCount).toBe(0)
  })
})
