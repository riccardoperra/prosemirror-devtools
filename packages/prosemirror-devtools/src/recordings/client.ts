import { inspectionQueryCatalog } from '../inspection/catalog'
import { resolveInspectionLimits, serializeInspectionValue } from '../inspection/serialization'
import type {
  InspectionCapability,
  InspectionCoverage,
  InspectionEvidence,
  InspectionLimits,
  InspectionReadPoint,
  InspectionResult,
  InspectionTarget,
  ProseMirrorInspectionClient
} from '../inspection/types'
import { samePoint, sameQuery, sameTarget } from './identity'
import type { ProseMirrorRecording, RecordedPoint } from './types'
import { parseProseMirrorRecording } from './validation'

interface ResponseContext {
  readonly point: InspectionReadPoint | null
  readonly limits: InspectionLimits
  readonly target?: InspectionTarget
}

function recordingCoverage(
  recording: ProseMirrorRecording,
  limits: InspectionLimits
): InspectionCoverage {
  return {
    complete: false,
    gaps: recording.editor.capture.gaps.slice(-limits.maxItems),
    truncated: recording.editor.capture.gaps.length > limits.maxItems,
    limits,
    notes: [
      'Offline recording. Only explicitly captured query scopes are available.',
      ...recording.omissions.slice(0, 10).map((entry) => `${entry.scope}: ${entry.reason}`)
    ]
  }
}

function recordedCapabilities(points: readonly RecordedPoint[]): readonly InspectionCapability[] {
  return inspectionQueryCatalog.map((query) => ({
    id: query.kind,
    version: '1',
    label: query.kind,
    description: query.description,
    prerequisites: query.prerequisites,
    queries: [query.kind],
    evidence: points.some((point) => point.queries.some((entry) => entry.query.kind === query.kind))
      ? { kind: 'available', value: true }
      : { kind: 'unobserved', reason: 'This query scope was not included in the recording.' }
  }))
}

interface ReplayContext {
  readonly target: InspectionTarget
  readonly point: InspectionReadPoint
  readonly limits: InspectionLimits
}

function replayResult(
  result: InspectionResult,
  { target, point, limits }: ReplayContext
): InspectionResult {
  const items = result.kind === 'available' && Array.isArray(result.value) ? result.value : null
  const truncated = items !== null && items.length > limits.maxItems
  const evidence =
    result.kind === 'available'
      ? serializeInspectionValue(items?.slice(0, limits.maxItems) ?? result.value, limits)
      : { kind: result.kind, reason: result.reason }
  return {
    ...evidence,
    target,
    point,
    coverage: {
      ...result.coverage,
      limits,
      complete: result.coverage.complete && evidence.kind === 'available' && !truncated,
      truncated: result.coverage.truncated || truncated,
      notes: [
        ...result.coverage.notes,
        'Offline evidence from a captured query. It does not attest to an action in the current browser.'
      ]
    }
  }
}

/** Creates a new static offline source. It cannot attach, dispatch, restore, or resolve a live DOM. */
export function createProseMirrorRecordingClient(
  input: ProseMirrorRecording
): ProseMirrorInspectionClient {
  const recording = parseProseMirrorRecording(input)
  const namespace =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  const source = {
    kind: 'offline',
    id: `recording:${namespace}`,
    recordingId: recording.id
  } satisfies ProseMirrorInspectionClient['source']
  const target: InspectionTarget = {
    sourceId: source.id,
    editorId: recording.origin.target.editorId,
    sessionId: `offline:${namespace}`,
    generation: 1
  }
  const rewrite = (point: InspectionReadPoint): InspectionReadPoint => ({ ...point, target })
  const currentPoint = rewrite(recording.current.point)
  const points: readonly RecordedPoint[] = [
    recording.current,
    ...recording.dispatches.flatMap((dispatch) =>
      dispatch.kind === 'available' ? [dispatch.before, dispatch.after] : []
    )
  ]
  const respond = <T>(
    evidence: InspectionEvidence<T>,
    context: ResponseContext
  ): InspectionResult<T> => ({
    ...evidence,
    target: context.target ?? context.point?.target ?? target,
    point: context.point,
    coverage: recordingCoverage(recording, context.limits)
  })
  const defaults = resolveInspectionLimits()
  const capabilities = recordedCapabilities(points)
  const pin: ProseMirrorInspectionClient['pin'] = (request) => {
    if (!sameTarget(request.target, target))
      return respond(
        {
          kind: 'unsupported',
          reason: 'This target does not belong to this offline recording source.'
        },
        { point: null, limits: defaults, target: request.target }
      )
    const at = request.at
    if (at?.kind !== 'transaction')
      return respond(
        { kind: 'available', value: currentPoint },
        { point: currentPoint, limits: defaults }
      )
    const dispatch = recording.dispatches.find(({ id }) => id === at.id)
    if (!dispatch)
      return respond(
        { kind: 'unobserved', reason: 'This dispatch ID was not included in the recording.' },
        { point: null, limits: defaults }
      )
    if (dispatch.kind === 'unavailable') {
      const { result } = dispatch
      return respond(
        { kind: result.kind, reason: result.reason },
        { point: result.point ? rewrite(result.point) : null, limits: defaults }
      )
    }
    const point = rewrite(at.phase === 'before' ? dispatch.before.point : dispatch.after.point)
    return respond({ kind: 'available', value: point }, { point, limits: defaults })
  }
  const read: ProseMirrorInspectionClient['read'] = (request) => {
    const limits = resolveInspectionLimits(request.limits)
    const context = { point: request.point, limits }
    if (!sameTarget(request.point.target, target))
      return respond(
        {
          kind: 'unsupported',
          reason: 'This target does not belong to this offline recording source.'
        },
        context
      )
    const capturedPoint = points.find((point) => samePoint(rewrite(point.point), request.point))
    if (!capturedPoint)
      return respond(
        { kind: 'unobserved', reason: 'This read point was not included in the recording.' },
        context
      )
    const captured = capturedPoint.queries.find((entry) => sameQuery(entry.query, request.query))
    if (!captured)
      return respond(
        {
          kind: 'unobserved',
          reason: 'This query and its exact parameters were not included at this recording point.'
        },
        context
      )
    return replayResult(captured.result, { target, point: request.point, limits })
  }
  return {
    source,
    catalog: () => ({ version: 1, source, queries: inspectionQueryCatalog }),
    listEditors: () => [
      {
        target,
        label: recording.editor.label,
        registeredAt: recording.createdAt,
        capture: { ...recording.editor.capture, kind: 'paused' },
        capabilities
      }
    ],
    pin,
    read,
    query(request) {
      const pinned = pin(request)
      if (pinned.kind !== 'available') return pinned
      const { query, limits } = request
      return read(limits ? { point: pinned.value, query, limits } : { point: pinned.value, query })
    },
    subscribe: () => () => {}
  }
}
