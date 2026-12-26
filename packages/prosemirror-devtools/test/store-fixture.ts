import type { EditorView } from 'prosemirror-view'

import { createTestState } from './helpers'
export function viewForState(state = createTestState()): EditorView {
  return { state } as EditorView
}
