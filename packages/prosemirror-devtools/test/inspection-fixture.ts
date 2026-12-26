import type { Plugin } from 'prosemirror-state'
import { afterEach, vi } from 'vitest'

import {
  createProseMirrorInspectionClient,
  createProseMirrorDevtoolsSession,
  createProseMirrorDevtoolsStore,
  type CreateProseMirrorDevtoolsSessionOptions,
  type InspectionEvidence
} from '../src/core'
import { createTestState, createTestView } from './helpers'

export const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

export function available<T>(evidence: InspectionEvidence<T>): T {
  if (evidence.kind !== 'available') throw new Error(`${evidence.kind}: ${evidence.reason}`)
  return evidence.value
}

export function setup(
  options: Omit<CreateProseMirrorDevtoolsSessionOptions, 'id' | 'store'> = {},
  plugins: readonly Plugin[] = []
) {
  const store = createProseMirrorDevtoolsStore()
  const session = createProseMirrorDevtoolsSession({
    id: 'editor',
    store,
    performanceMarks: false,
    ...options
  })
  const view = createTestView(
    createTestState({ text: 'hello', plugins: session.instrumentPlugins(plugins) })
  )
  session.attach(view)
  cleanups.push(
    () => view.destroy(),
    () => session.dispose()
  )
  const client = createProseMirrorInspectionClient({ store })
  const target = client.listEditors()[0]?.target
  if (!target) throw new Error('The real editor must be discoverable.')
  return { store, session, view, client, target }
}
