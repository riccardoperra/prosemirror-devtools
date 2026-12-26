import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'

import { type DevtoolsDiagnosticsSnapshot, uninstrumentedPluginsReason } from '../core/diagnostics'
import { getRecordedTransactionDocument } from '../core/store/transaction-record'
import type {
  LiveInspectionState,
  RegisteredProseMirrorInstance,
  SerializedValue,
  TransactionRecord
} from '../core/types'
import { inspectionCapabilities } from './catalog'
import {
  type BoundedItems,
  createDocumentReader,
  missingTransaction,
  pluginSummaries,
  schemaSummary,
  transactionDetail,
  transactionSummary
} from './records'
import { serializeInspectorEvidence } from './serialization'
import type {
  InspectionEvidence,
  InspectionLimits,
  InspectionQuery,
  InspectionReadPoint,
  ProseMirrorInspector
} from './types'

type QueryOf<Kind extends InspectionQuery['kind']> = Extract<InspectionQuery, { kind: Kind }>
type LivePoint = Extract<InspectionReadPoint, { kind: 'live' }>
type TransactionPoint = Extract<InspectionReadPoint, { kind: 'transaction' }>
type Evidence = InspectionEvidence<unknown>

export type ReadSubject =
  | { readonly kind: 'live'; readonly point: LivePoint; readonly state: EditorState }
  | {
      readonly kind: 'transaction'
      readonly point: TransactionPoint
      readonly record: TransactionRecord
    }

export interface ReadScope {
  readonly limits: InspectionLimits
  readonly bounded: BoundedItems
  note(text: string): void
}

export interface QueryContext {
  readonly instance: RegisteredProseMirrorInstance
  readonly inspection: LiveInspectionState
  readonly subject: ReadSubject
  readonly scope: ReadScope
}

function readDocumentRange(
  doc: ProseMirrorNode,
  query: QueryOf<'document'>,
  limits: InspectionLimits
): Evidence {
  if (query.from === undefined && query.to === undefined)
    return { kind: 'available', value: createDocumentReader(limits)(doc) }
  const from = query.from ?? 0
  const to = query.to ?? doc.content.size
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 0 ||
    to < from ||
    to > doc.content.size
  )
    return {
      kind: 'error',
      reason: 'Document range must use valid ordered positions in this document.'
    }
  const slice = doc.slice(from, to)
  const content: SerializedValue[] = []
  const readNode = createDocumentReader(limits)
  slice.content.forEach((node) => content.push(readNode(node)))
  return {
    kind: 'available',
    value: { kind: 'slice', from, to, content, openStart: slice.openStart, openEnd: slice.openEnd }
  }
}

function readDocument(
  query: QueryOf<'document'>,
  subject: ReadSubject,
  limits: InspectionLimits
): Evidence {
  if (subject.kind === 'live') return readDocumentRange(subject.state.doc, query, limits)
  const { point, record } = subject
  const doc = getRecordedTransactionDocument(record, point.phase)
  if (doc) return readDocumentRange(doc, query, limits)
  if (query.from !== undefined || query.to !== undefined)
    return {
      kind: 'unsupported',
      reason: 'This external record does not retain immutable documents for range reads.'
    }
  return { kind: 'available', value: point.phase === 'before' ? record.docBefore : record.docAfter }
}

function readSelection(subject: ReadSubject): Evidence {
  if (subject.kind === 'transaction') {
    const { point, record } = subject
    return {
      kind: 'available',
      value: point.phase === 'before' ? record.selectionBefore : record.selectionAfter
    }
  }
  const { selection } = subject.state
  return {
    kind: 'available',
    value: {
      ...selection.toJSON(),
      from: selection.from,
      to: selection.to,
      anchor: selection.anchor,
      head: selection.head,
      empty: selection.empty
    }
  }
}

function retainedAt(item: TransactionRecord, point: InspectionReadPoint): boolean {
  return (
    point.kind !== 'transaction' ||
    item.id < point.transactionId ||
    (item.id === point.transactionId && point.phase === 'after')
  )
}

function matchesTransactionsQuery(
  item: TransactionRecord,
  query: QueryOf<'transactions'>
): boolean {
  return (
    (query.afterId === undefined || item.id > query.afterId) &&
    (query.beforeId === undefined || item.id < query.beforeId) &&
    (query.applicationStatus === undefined || item.applicationStatus === query.applicationStatus)
  )
}

function readTransactions(query: QueryOf<'transactions'>, context: QueryContext): Evidence {
  const { point } = context.subject
  const matching = context.instance.transactions.filter(
    (item) => retainedAt(item, point) && matchesTransactionsQuery(item, query)
  )
  return { kind: 'available', value: context.scope.bounded(matching).map(transactionSummary) }
}

function readTransaction(query: QueryOf<'transaction'>, context: QueryContext): Evidence {
  const { instance, scope } = context
  const { point } = context.subject
  if (
    point.kind === 'transaction' &&
    (query.id > point.transactionId ||
      (query.id === point.transactionId && point.phase === 'before'))
  )
    return { kind: 'unobserved', reason: 'The requested dispatch is beyond this read point.' }
  const transaction = instance.transactions.find((item) => item.id === query.id)
  if (!transaction) return missingTransaction(instance, query.id)
  if (transaction.captureErrors?.length)
    scope.note(
      'Some dispatch fields failed during capture. Inspect captureErrors and per-field evidence.'
    )
  return {
    kind: 'available',
    value: transactionDetail(transaction, scope.limits, scope.bounded)
  }
}

function readInspector(
  inspector: ProseMirrorInspector,
  subject: Extract<ReadSubject, { kind: 'live' }>,
  limits: InspectionLimits
): InspectionEvidence {
  return serializeInspectorEvidence(
    () =>
      inspector.read({ state: subject.state, target: subject.point.target, point: subject.point }),
    limits
  )
}

function readContribution(id: string, context: QueryContext): Evidence {
  const { subject } = context
  if (subject.kind === 'transaction')
    return (
      subject.record.inspection?.projections.find((projection) => projection.id === id)
        ?.evidence ?? {
        kind: 'unobserved',
        reason: 'No projection for this inspector was captured at this dispatch.'
      }
    )
  const inspector = context.inspection.inspectors.find((entry) => entry.descriptor.id === id)
  return inspector
    ? readInspector(inspector, subject, context.scope.limits)
    : { kind: 'unsupported', reason: 'The requested semantic inspector is not registered.' }
}

function listContributions(context: QueryContext): Evidence {
  const { subject, scope } = context
  const projections =
    subject.kind === 'live'
      ? scope.bounded(context.inspection.inspectors).map((inspector) => ({
          id: inspector.descriptor.id,
          version: inspector.descriptor.version,
          evidence: readInspector(inspector, subject, scope.limits)
        }))
      : scope.bounded(subject.record.inspection?.projections ?? [])
  if (projections.some((projection) => projection.evidence.kind !== 'available'))
    scope.note(
      'Some semantic inspector projections are unavailable. Inspect each projection before checking its value.'
    )
  return projections.length > 0
    ? { kind: 'available', value: projections }
    : { kind: 'unsupported', reason: 'No semantic inspector projections are available.' }
}

function readContributions(
  query: QueryOf<'contribution' | 'contributions'>,
  context: QueryContext
): Evidence {
  const { subject } = context
  if (subject.kind === 'transaction' && subject.point.phase === 'before')
    return {
      kind: 'unobserved',
      reason:
        'Retained inspector projections describe the end of the dispatch. Inspect their explicit before projection when available.'
    }
  return query.kind === 'contribution'
    ? readContribution(query.id, context)
    : listContributions(context)
}

interface DiagnosticChannel {
  readonly values: readonly unknown[]
  readonly retentionNote: string | null
  readonly evicted: boolean
}

function diagnosticChannel(
  query: QueryOf<'events' | 'decorations' | 'nodeViews'>,
  diagnostics: DevtoolsDiagnosticsSnapshot
): DiagnosticChannel {
  const retention = diagnostics.retention
  switch (query.kind) {
    case 'events': {
      const discarded = retention?.events.discarded
      return {
        values: diagnostics.events.filter(
          (event) =>
            (query.afterId === undefined || event.id > query.afterId) &&
            (query.name === undefined || event.name === query.name)
        ),
        retentionNote: discarded
          ? `${discarded} event observations were evicted or cleared. The retained list does not cover the full session.`
          : null,
        evicted: Boolean(discarded) && diagnostics.events.length === 0
      }
    }
    case 'decorations':
      return {
        values: diagnostics.decorations,
        retentionNote: retention?.decorations.truncated
          ? 'Decoration sources or ranges exceeded their capture budget.'
          : null,
        evicted: false
      }
    case 'nodeViews': {
      const discarded = retention?.nodeViews.discarded
      return {
        values: diagnostics.nodeViews,
        retentionNote: discarded ? `${discarded} NodeView records were evicted or cleared.` : null,
        evicted: false
      }
    }
  }
}

function readDiagnostics(
  query: QueryOf<'events' | 'decorations' | 'nodeViews'>,
  context: QueryContext
): Evidence {
  const { instance, scope } = context
  if (!instance.diagnostics)
    return { kind: 'disabled', reason: 'Diagnostics were not enabled for this session.' }
  if (context.subject.kind !== 'live')
    return {
      kind: 'unobserved',
      reason: 'This channel does not retain historical snapshots. Query an explicit live point.'
    }
  const diagnostics = instance.diagnostics.getSnapshot()
  const uninstrumented = uninstrumentedPluginsReason(diagnostics)
  if (uninstrumented && query.kind !== 'events')
    return { kind: 'unobserved', reason: uninstrumented }
  const channel = diagnosticChannel(query, diagnostics)
  if (uninstrumented)
    scope.note(
      'Plugin hooks and input handlers are not instrumented. Retained events include traced commands only.'
    )
  if (channel.retentionNote) scope.note(channel.retentionNote)
  if (!diagnostics.retention)
    scope.note('This external diagnostics controller does not declare retention coverage.')
  if (channel.values.length > 0) return { kind: 'available', value: scope.bounded(channel.values) }
  if (channel.evicted)
    return { kind: 'expired', reason: 'The observed event records were evicted or cleared.' }
  return {
    kind: 'unobserved',
    reason:
      uninstrumented ??
      'No matching observation is retained. An empty trace does not prove the event did not happen.'
  }
}

function readSchema({ subject, scope }: QueryContext): Evidence {
  return subject.kind === 'live'
    ? { kind: 'available', value: schemaSummary(subject.state, scope.limits, scope.bounded) }
    : { kind: 'unobserved', reason: 'Schema descriptors were not retained for this dispatch.' }
}

function readPlugins({ subject, scope }: QueryContext): Evidence {
  return subject.kind === 'live'
    ? { kind: 'available', value: pluginSummaries(subject.state, scope.limits, scope.bounded) }
    : {
        kind: 'unobserved',
        reason: 'Historical plugin state requires an explicitly registered semantic serializer.'
      }
}

export function readInspectionQuery(query: InspectionQuery, context: QueryContext): Evidence {
  switch (query.kind) {
    case 'document':
      return readDocument(query, context.subject, context.scope.limits)
    case 'selection':
      return readSelection(context.subject)
    case 'transactions':
      return readTransactions(query, context)
    case 'transaction':
      return readTransaction(query, context)
    case 'capabilities':
      return {
        kind: 'available',
        value: context.scope.bounded(inspectionCapabilities(context.instance))
      }
    case 'contribution':
    case 'contributions':
      return readContributions(query, context)
    case 'events':
    case 'decorations':
    case 'nodeViews':
      return readDiagnostics(query, context)
    case 'schema':
      return readSchema(context)
    case 'plugins':
      return readPlugins(context)
    default: {
      const exhaustive: never = query
      return { kind: 'unsupported', reason: `Unknown inspection query ${String(exhaustive)}.` }
    }
  }
}
