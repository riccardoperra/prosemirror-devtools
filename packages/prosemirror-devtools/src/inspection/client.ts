import { getInspectionStateId } from '../core/state-id'
import { prosemirrorDevtoolsStore } from '../core/store/create-devtools-store'
import type { LiveInspectionState, RegisteredProseMirrorInstance } from '../core/types'
import { inspectionCapabilities, inspectionQueryCatalog } from './catalog'
import { readInspectionQuery, type ReadScope, type ReadSubject } from './queries'
import { missingTransaction } from './records'
import {
  defaultInspectionLimits,
  describeInspectionError,
  resolveInspectionLimits,
  serializeInspectorEvidence
} from './serialization'
import type {
  CreateProseMirrorInspectionClientOptions,
  InspectionCoverage,
  InspectionEditor,
  InspectionEvidence,
  InspectionLimits,
  InspectionPinRequest,
  InspectionReadPoint,
  InspectionReadRequest,
  InspectionResult,
  InspectionTarget,
  ProseMirrorInspectionClient
} from './types'

type LivePoint = Extract<InspectionReadPoint, { kind: 'live' }>

interface ResponseContext {
  readonly target: InspectionTarget
  readonly point: InspectionReadPoint | null
  readonly limits: InspectionLimits
}

function coverage(
  instance: RegisteredProseMirrorInstance | undefined,
  limits: InspectionLimits
): InspectionCoverage {
  const capture = instance?.inspection?.capture
  const gaps = capture?.gaps ?? []
  return {
    complete: gaps.length === 0 && (capture?.omittedGapCount ?? 0) === 0,
    gaps: gaps.slice(-limits.maxItems).map((gap) => ({ ...gap })),
    truncated: gaps.length > limits.maxItems,
    limits: { ...limits },
    notes:
      capture?.kind === 'paused'
        ? ['Detailed capture is paused. Current state reads remain available.']
        : []
  }
}

function liveMatches(instance: RegisteredProseMirrorInstance, point: LivePoint): boolean {
  return (
    instance.inspection?.revision === point.revision &&
    getInspectionStateId(instance.inspection.getState()) === point.stateId &&
    instance.dispatchCount === point.dispatchId &&
    (instance.diagnostics?.getSnapshot().version ?? null) === point.diagnosticsVersion
  )
}

function pinPoint(
  instance: RegisteredProseMirrorInstance,
  inspection: LiveInspectionState,
  { target, at }: InspectionPinRequest
): InspectionEvidence<InspectionReadPoint> {
  if (at?.kind !== 'transaction')
    return {
      kind: 'available',
      value: {
        kind: 'live',
        target,
        revision: inspection.revision,
        stateId: getInspectionStateId(inspection.getState()),
        dispatchId: instance.dispatchCount,
        diagnosticsVersion: instance.diagnostics?.getSnapshot().version ?? null
      }
    }
  const record = instance.transactions.find((entry) => entry.id === at.id)
  if (!record) return missingTransaction(instance, at.id)
  return {
    kind: 'available',
    value: {
      kind: 'transaction',
      target,
      revision: record.inspection?.revision ?? 0,
      transactionId: record.id,
      phase: at.phase ?? 'after'
    }
  }
}

function resolveSubject(
  instance: RegisteredProseMirrorInstance,
  inspection: LiveInspectionState,
  point: InspectionReadPoint
): InspectionEvidence<ReadSubject> {
  if (point.kind === 'live') {
    if (!liveMatches(instance, point))
      return {
        kind: 'expired',
        reason: 'This live read point advanced. Pin a new point explicitly.'
      }
    return { kind: 'available', value: { kind: 'live', point, state: inspection.getState() } }
  }
  const record = instance.transactions.find((entry) => entry.id === point.transactionId)
  if (!record) return missingTransaction(instance, point.transactionId)
  if (point.revision !== (record.inspection?.revision ?? 0))
    return {
      kind: 'expired',
      reason: 'This transaction read point does not match its retained revision.'
    }
  return { kind: 'available', value: { kind: 'transaction', point, record } }
}

interface CollectedReadScope extends ReadScope {
  readonly notes: readonly string[]
  isTruncated(): boolean
}

function createReadScope(limits: InspectionLimits): CollectedReadScope {
  let truncated = false
  const notes: string[] = []
  return {
    limits,
    notes,
    bounded: <T>(values: readonly T[]): readonly T[] => {
      if (values.length > limits.maxItems) truncated = true
      return values.slice(0, limits.maxItems)
    },
    note: (text: string) => {
      notes.push(text)
    },
    isTruncated: () => truncated
  }
}

function withReadScope(result: InspectionResult, scope: CollectedReadScope): InspectionResult {
  const truncated = scope.isTruncated()
  return {
    ...result,
    coverage: {
      ...result.coverage,
      complete: result.coverage.complete && !truncated && scope.notes.length === 0,
      truncated: result.coverage.truncated || truncated,
      notes: [...result.coverage.notes, ...scope.notes]
    }
  }
}

function describeEditor(instance: RegisteredProseMirrorInstance): InspectionEditor[] {
  const inspection = instance.inspection
  if (!inspection) return []
  const { capture } = inspection
  return [
    {
      target: { ...inspection.target },
      label: instance.label,
      registeredAt: instance.registeredAt,
      capture: {
        ...capture,
        gaps: capture.gaps.map((gap) => ({ ...gap })),
        profile: {
          ...capture.profile,
          budgets: {
            ...capture.profile.budgets,
            projections: { ...capture.profile.budgets.projections }
          }
        }
      },
      capabilities: inspectionCapabilities(instance)
    }
  ]
}

export function createProseMirrorInspectionClient(
  options: CreateProseMirrorInspectionClientOptions = {}
): ProseMirrorInspectionClient {
  const store = options.store ?? prosemirrorDevtoolsStore
  const source = {
    kind: 'live',
    id: store.sourceId
  } satisfies ProseMirrorInspectionClient['source']
  const locate = (target: InspectionTarget): InspectionEvidence<RegisteredProseMirrorInstance> => {
    if (target.sourceId !== source.id)
      return { kind: 'unsupported', reason: 'This target belongs to a different source.' }
    const instance = store.getInstance(target.editorId)
    const current = instance?.inspection?.target
    if (
      !instance ||
      !current ||
      current.sessionId !== target.sessionId ||
      current.generation !== target.generation
    ) {
      return {
        kind: 'expired',
        reason: 'This editor session is no longer registered. Discover a new target explicitly.'
      }
    }
    return { kind: 'available', value: instance }
  }
  const respond = <T>(
    evidence: InspectionEvidence<T>,
    { target, point, limits }: ResponseContext
  ): InspectionResult<T> => {
    const captured = coverage(store.getInstance(target.editorId), limits)
    return {
      ...evidence,
      target,
      point,
      coverage: { ...captured, complete: evidence.kind === 'available' && captured.complete }
    }
  }
  const pinEvidence = (request: InspectionPinRequest): InspectionEvidence<InspectionReadPoint> => {
    const located = locate(request.target)
    if (located.kind !== 'available') return located
    const instance = located.value
    if (!instance.inspection)
      return { kind: 'unsupported', reason: 'This store does not publish inspection identities.' }
    try {
      return pinPoint(instance, instance.inspection, request)
    } catch (error) {
      return { kind: 'error', reason: describeInspectionError(error) }
    }
  }
  const pin = (request: InspectionPinRequest): InspectionResult<InspectionReadPoint> => {
    const evidence = pinEvidence(request)
    const point = evidence.kind === 'available' ? evidence.value : null
    return respond(evidence, { target: request.target, point, limits: defaultInspectionLimits })
  }

  const read = ({ point, query, limits: requested }: InspectionReadRequest): InspectionResult => {
    const limits = resolveInspectionLimits(requested)
    const finish = (evidence: InspectionEvidence): InspectionResult =>
      respond(evidence, { target: point.target, point, limits })
    const located = locate(point.target)
    if (located.kind !== 'available') return finish(located)
    const instance = located.value
    const inspection = instance.inspection
    if (!inspection)
      return finish({ kind: 'unsupported', reason: 'This store does not publish inspection data.' })
    const scope = createReadScope(limits)
    try {
      const subject = resolveSubject(instance, inspection, point)
      if (subject.kind !== 'available') return finish(subject)
      const evidence = serializeInspectorEvidence(
        () => readInspectionQuery(query, { instance, inspection, subject: subject.value, scope }),
        limits
      )
      const current = store.getInstance(point.target.editorId)
      if (point.kind === 'live' && (!current || !liveMatches(current, point)))
        return finish({
          kind: 'expired',
          reason: 'The editor advanced during this read. No mixed result was returned.'
        })
      return withReadScope(finish(evidence), scope)
    } catch (error) {
      return finish({ kind: 'error', reason: describeInspectionError(error) })
    }
  }

  return {
    source,
    catalog: () => ({
      version: 1,
      source: { ...source },
      queries: inspectionQueryCatalog.map((query) => ({
        ...query,
        prerequisites: [...query.prerequisites]
      }))
    }),
    listEditors: () => store.getSnapshot().instances.flatMap(describeEditor),
    pin,
    read,
    query(request) {
      const pinned = pin(request)
      if (pinned.kind !== 'available') return pinned
      const { query } = request
      return read(
        request.limits === undefined
          ? { point: pinned.value, query }
          : { point: pinned.value, query, limits: request.limits }
      )
    },
    subscribe({ target }, listener) {
      if (locate(target).kind !== 'available') return () => {}
      return store.subscribeInstance(target.editorId, listener)
    }
  }
}
