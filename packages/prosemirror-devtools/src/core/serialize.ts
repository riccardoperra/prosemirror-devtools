import type { Node as ProseMirrorNode, Schema } from 'prosemirror-model'
import type { EditorState, Plugin } from 'prosemirror-state'

import type { PluginInspection, SchemaInspection, SerializedValue, StateInspection } from './types'

const textSizeByImmutableDocument = new WeakMap<ProseMirrorNode, number>()

function readDocumentStats(doc: ProseMirrorNode): StateInspection['stats'] {
  let textSize = textSizeByImmutableDocument.get(doc)
  if (textSize === undefined) {
    textSize = doc.textBetween(0, doc.content.size).length
    textSizeByImmutableDocument.set(doc, textSize)
  }
  return { nodeSize: doc.nodeSize, childCount: doc.childCount, textSize }
}

export function inspectState(state: EditorState): StateInspection {
  const { $from } = state.selection
  const activeMarks = state.storedMarks ?? $from.marks()
  let serializedDocument: SerializedValue | undefined
  let stats: StateInspection['stats'] | undefined
  return {
    get doc() {
      serializedDocument ??= serializeDocument(state.doc)
      return serializedDocument
    },
    selection: {
      ...state.selection.toJSON(),
      from: state.selection.from,
      to: state.selection.to,
      anchor: state.selection.anchor,
      head: state.selection.head,
      empty: state.selection.empty
    },
    storedMarks: state.storedMarks?.map((mark) => mark.toJSON()) ?? [],
    activeMarks: activeMarks.map((mark) => mark.toJSON()),
    get stats() {
      stats ??= readDocumentStats(state.doc)
      return stats
    }
  }
}

export function inspectPlugins(state: EditorState): PluginInspection[] {
  return state.plugins.map((plugin: Plugin, index) => {
    let pluginState: unknown
    let hasState: boolean
    try {
      pluginState = plugin.getState(state)
      hasState = pluginState !== undefined
    } catch (error) {
      pluginState = error
      hasState = true
    }
    return {
      key: (plugin as unknown as { key: string }).key,
      index,
      hasState,
      state: pluginState,
      props: Object.keys(plugin.props).sort()
    }
  })
}

function inspectSpecMap(schema: Schema, kind: 'nodes' | 'marks'): Record<string, unknown> {
  const map = schema.spec[kind]
  const output: Record<string, unknown> = {}
  map.forEach((name, spec) => {
    output[name] = spec
  })
  return output
}

export function inspectSchema(schema: Schema): SchemaInspection {
  return {
    nodes: inspectSpecMap(schema, 'nodes'),
    marks: inspectSpecMap(schema, 'marks'),
    topNodeType: schema.topNodeType.name
  }
}

/**
 * Serializes the complete ProseMirror document JSON, which is already acyclic and JSON-safe.
 * Nothing is truncated, so transaction time-travel and snapshots stay restorable even for deeply
 * nested or very large documents.
 */
export function serializeDocument(node: ProseMirrorNode): SerializedValue {
  return node.toJSON() as SerializedValue
}
