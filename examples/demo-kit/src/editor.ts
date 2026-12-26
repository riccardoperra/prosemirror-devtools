import { Schema, type MarkType, type Node, type NodeType } from 'prosemirror-model'
import { schema as basicSchema } from 'prosemirror-schema-basic'
import { addListNodes } from 'prosemirror-schema-list'
import type { Selection } from 'prosemirror-state'

export const editorSchema = new Schema({
  nodes: addListNodes(basicSchema.spec.nodes, 'paragraph block*', 'block'),
  marks: basicSchema.spec.marks
})

function nodeType(name: string): NodeType {
  const type = editorSchema.nodes[name]
  if (!type) throw new Error(`The demo schema is missing the "${name}" node`)
  return type
}

function markType(name: string): MarkType {
  const type = editorSchema.marks[name]
  if (!type) throw new Error(`The demo schema is missing the "${name}" mark`)
  return type
}

export const nodes = {
  blockquote: nodeType('blockquote'),
  bulletList: nodeType('bullet_list'),
  heading: nodeType('heading'),
  orderedList: nodeType('ordered_list'),
  paragraph: nodeType('paragraph')
}
export const marks = { em: markType('em'), strong: markType('strong') }

export type EditorStats = {
  characters: number
  words: number
  selection: string
  transactions: number
}

export function initialDocument(): Node {
  return editorSchema.nodeFromJSON({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Editor playground' }]
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Edit this document to inspect state, plugins, ' },
          { type: 'text', marks: [{ type: 'strong' }], text: 'transactions' },
          { type: 'text', text: ', and timings.' }
        ]
      },
      {
        type: 'bullet_list',
        content: ['Formatting and history', 'Word count and slow-apply plugins'].map((text) => ({
          type: 'list_item',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
        }))
      }
    ]
  })
}

export function statsFor(
  { doc, selection }: { readonly doc: Node; readonly selection: Selection },
  transactions: number
): EditorStats {
  const text = doc.textBetween(0, doc.content.size, ' ').trim()
  const { from, to } = selection
  return {
    characters: text.length,
    words: text.length === 0 ? 0 : text.split(/\s+/u).length,
    selection: from === to ? String(from) : `${from}–${to}`,
    transactions
  }
}

export function staggeredLatencyMs(transactionCount: number): number {
  return 5.5 + (transactionCount % 4) * 0.7
}

export function spinFor(milliseconds: number): void {
  const start = performance.now()
  let checksum = 0
  while (performance.now() - start < milliseconds) checksum = (checksum * 31 + 17) % 65_521
  void checksum
}

export function disposeRegistration(registration: unknown): void {
  if (typeof registration === 'function') return registration()
  if (!registration || typeof registration !== 'object') return
  for (const method of ['detach', 'dispose', 'destroy', 'unregister'] as const) {
    const candidate = Reflect.get(registration, method)
    if (typeof candidate === 'function') {
      candidate.call(registration)
      return
    }
  }
}
