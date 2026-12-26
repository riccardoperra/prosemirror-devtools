import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'

import type {
  RegisteredProseMirrorInstance,
  SerializedValue,
  TransactionRecord
} from '../core/types'
import { serializeInspectionValue, serializeInspectorEvidence } from './serialization'
import type { InspectionEvidence, InspectionLimits } from './types'

export type BoundedItems = <T>(values: readonly T[]) => readonly T[]

export function missingTransaction(
  instance: RegisteredProseMirrorInstance,
  id: number
): InspectionEvidence<never> {
  const gap = instance.inspection?.capture.gaps.find(
    (entry) => id >= entry.firstDispatchId && id <= entry.lastDispatchId
  )
  if (gap?.reason === 'paused')
    return {
      kind: 'unobserved',
      reason: 'This dispatch occurred while detailed capture was paused.'
    }
  return id <= instance.dispatchCount
    ? { kind: 'expired', reason: 'The requested dispatch is no longer retained.' }
    : { kind: 'unobserved', reason: 'The requested dispatch has not been observed.' }
}

export function transactionSummary(record: TransactionRecord) {
  return {
    id: record.id,
    timestamp: record.timestamp,
    sessionId: record.sessionId,
    applicationStatus: record.applicationStatus,
    appliedTransactionCount: record.appliedTransactionCount,
    appendedTransactionCount: record.appendedTransactionCount,
    docChanged: record.docChanged,
    selectionSet: record.selectionSet,
    stepCount: record.stepCount,
    totalDuration: record.totalDuration,
    parentDispatchId: record.inspection?.parentDispatchId ?? null,
    error: record.error,
    captureErrors: record.captureErrors ?? []
  }
}

export function transactionDetail(
  record: TransactionRecord,
  limits: InspectionLimits,
  bounded: BoundedItems
) {
  return {
    ...transactionSummary(record),
    applyDuration: record.applyDuration,
    viewUpdateDuration: record.viewUpdateDuration,
    customDispatchDuration: record.customDispatchDuration,
    phaseTimings: bounded(record.phaseTimings),
    transactions: bounded(record.transactions).map((transaction) => ({
      index: transaction.index,
      appended: transaction.appended,
      docChanged: transaction.docChanged,
      selectionSet: transaction.selectionSet,
      storedMarksSet: transaction.storedMarksSet,
      steps: bounded(transaction.steps),
      maps: transaction.stepDetails
        ? bounded(transaction.stepDetails).map((step) => ({
            index: step.index,
            ranges: bounded(step.ranges),
            documentSizeBefore: step.documentSizeBefore,
            documentSizeAfter: step.documentSizeAfter,
            mirror: step.mirror
          }))
        : null,
      meta: serializeInspectionValue(transaction.meta, limits),
      captureError: transaction.captureError ?? null
    })),
    selectionBefore: record.selectionBefore,
    selectionAfter: record.selectionAfter,
    timings: bounded(record.timings),
    markers: bounded(record.markers).map((marker) => ({
      label: marker.label,
      category: marker.category,
      tone: marker.tone,
      startOffset: marker.startOffset,
      duration: marker.duration,
      data:
        marker.data === undefined
          ? { kind: 'unobserved', reason: 'No marker data was supplied.' }
          : serializeInspectionValue(marker.data, limits)
    })),
    projections: bounded(record.inspection?.projections ?? []),
    provenance: record.inspection
      ? {
          kind: record.inspection.provenance.kind,
          transactions: bounded(record.inspection.provenance.transactions),
          filters: bounded(record.inspection.provenance.filters),
          appends: bounded(record.inspection.provenance.appends).map((append) => ({
            ...append,
            inputTransactionIds: bounded(append.inputTransactionIds)
          }))
        }
      : { kind: 'unobserved', transactions: [], filters: [], appends: [] }
  }
}

function serializedOrThrow(value: unknown, limits: InspectionLimits): SerializedValue {
  const serialized = serializeInspectionValue(value, limits)
  if (serialized.kind !== 'available') throw new TypeError(serialized.reason)
  return serialized.value
}

export function createDocumentReader(
  limits: InspectionLimits
): (doc: ProseMirrorNode) => SerializedValue {
  let visited = 0
  let textBytes = 0
  const visit = (node: ProseMirrorNode, depth: number): SerializedValue => {
    if (++visited > limits.maxNodes || depth > limits.maxDepth)
      throw new RangeError(
        'Document scope exceeds the requested limits. Read a smaller position range.'
      )
    const result: { [key: string]: SerializedValue } = { type: node.type.name }
    if (Object.keys(node.attrs).length > 0) result.attrs = serializedOrThrow(node.attrs, limits)
    if (node.text !== undefined) {
      textBytes += node.text.length
      if (node.text.length > limits.maxStringLength || textBytes > limits.maxBytes)
        throw new RangeError(
          'Document text exceeds the requested limits. Read a smaller position range.'
        )
      result.text = node.text
    }
    if (node.marks.length > 0)
      result.marks = node.marks.map((mark) => serializedOrThrow(mark.toJSON(), limits))
    if (node.childCount > 0) {
      const children: SerializedValue[] = []
      node.forEach((child) => children.push(visit(child, depth + 1)))
      result.content = children
    }
    return result
  }
  return (doc) => visit(doc, 0)
}

export function schemaSummary(state: EditorState, limits: InspectionLimits, bounded: BoundedItems) {
  return {
    topNodeType: state.schema.topNodeType.name,
    nodes: bounded(Object.entries(state.schema.nodes)).map(([name, node]) => ({
      name,
      content: node.spec.content ?? '',
      group: node.spec.group ?? '',
      marks: node.spec.marks ?? '_',
      inline: node.isInline,
      text: node.isText,
      leaf: node.isLeaf,
      atom: node.isAtom,
      isolating: node.spec.isolating ?? false,
      selectable: node.spec.selectable ?? true,
      attributes: bounded(Object.entries(node.spec.attrs ?? {})).map(([name, attribute]) => ({
        name,
        required: !Object.hasOwn(attribute, 'default'),
        default: Object.hasOwn(attribute, 'default')
          ? serializeInspectionValue(attribute.default, limits)
          : null
      }))
    })),
    marks: bounded(Object.entries(state.schema.marks)).map(([name, mark]) => ({
      name,
      group: mark.spec.group ?? '',
      inclusive: mark.spec.inclusive ?? true,
      excludes: mark.spec.excludes ?? name
    }))
  }
}

export function pluginSummaries(
  state: EditorState,
  limits: InspectionLimits,
  bounded: BoundedItems
) {
  return bounded(state.plugins).map((plugin, index) => ({
    key: Reflect.get(plugin, 'key'),
    index,
    props: bounded(Object.keys(plugin.props).sort()),
    state: serializeInspectorEvidence(() => {
      const value = plugin.getState(state)
      return value === undefined
        ? { kind: 'unobserved', reason: 'This plugin has no state field.' }
        : { kind: 'available', value }
    }, limits)
  }))
}
