import type { Editor } from '@tiptap/core'

import { selectRange } from './invoice/commands'
import { findSection, nodeNames, pages } from './invoice/document'

export function selectSellerName(editor: Editor): boolean {
  const parties = findSection(editor.state.doc, nodeNames.parties)
  const name = parties?.node.firstChild?.firstChild
  if (!parties || !name) return false
  const start = parties.pos + 3
  return selectRange(editor, start, start + name.content.size)
}

export function caretInCoverIntro(editor: Editor): boolean {
  const cover = pages(editor.state.doc)[0]
  const intro = cover?.node.lastChild
  if (!cover || !intro?.isTextblock) return false
  const end = cover.pos + cover.node.nodeSize - 2
  return selectRange(editor, end, end)
}

export function caretInHeading(editor: Editor, text: string): boolean {
  let target: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (target !== null) return false
    if (node.type.name === 'heading' && node.textContent === text) target = pos + node.nodeSize - 1
    return !node.isTextblock
  })
  return target !== null && selectRange(editor, target, target)
}
