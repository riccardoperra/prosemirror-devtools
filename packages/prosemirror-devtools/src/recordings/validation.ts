import { serializeInspectionValue } from '../inspection/serialization'
import type { InspectionReadPoint, InspectionTarget } from '../inspection/types'
import {
  hasOnlyKeys,
  isCapture,
  isInteger,
  isLimits,
  isNonEmptyString,
  isObject,
  isPinResult,
  isPoint,
  isQuery,
  isResult,
  isSource,
  isTarget,
  isTimestamp
} from './guards'
import { lastDispatchId, samePoint, sameQuery, sameTarget } from './identity'
import type { ProseMirrorRecording, RecordedDispatch, RecordedPoint, RecordedQuery } from './types'
import { RECORDING_MAX_BYTES, RECORDING_MAX_DISPATCHES } from './types'

function isRecordedQuery(value: unknown): value is RecordedQuery {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['query', 'result']) &&
    isQuery(value.query) &&
    isResult(value.result)
  )
}

function queriesMatchPoint(queries: readonly RecordedQuery[], point: InspectionReadPoint): boolean {
  return queries.every(
    ({ query, result }, index) =>
      !queries.slice(0, index).some((earlier) => sameQuery(earlier.query, query)) &&
      sameTarget(result.target, point.target) &&
      result.point !== null &&
      samePoint(result.point, point) &&
      (query.kind !== 'transaction' ||
        point.kind !== 'transaction' ||
        query.id <= point.transactionId)
  )
}

function isRecordedPoint(value: unknown): value is RecordedPoint {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['point', 'queries']) &&
    isPoint(value.point) &&
    Array.isArray(value.queries) &&
    value.queries.every(isRecordedQuery) &&
    value.queries.length <= 40 &&
    queriesMatchPoint(value.queries, value.point)
  )
}

function isDispatchBoundary(
  before: InspectionReadPoint,
  after: InspectionReadPoint,
  id: number
): boolean {
  return (
    before.kind === 'transaction' &&
    after.kind === 'transaction' &&
    before.transactionId === id &&
    after.transactionId === id &&
    before.phase === 'before' &&
    after.phase === 'after' &&
    before.revision === after.revision &&
    sameTarget(before.target, after.target)
  )
}

function isDispatch(value: unknown): value is RecordedDispatch {
  if (!isObject(value) || !isInteger(value.id, 1)) return false
  if (value.kind === 'unavailable')
    return hasOnlyKeys(value, ['kind', 'id', 'result']) && isPinResult(value.result)
  return (
    value.kind === 'available' &&
    hasOnlyKeys(value, ['kind', 'id', 'before', 'after']) &&
    isRecordedPoint(value.before) &&
    isRecordedPoint(value.after) &&
    isDispatchBoundary(value.before.point, value.after.point, value.id)
  )
}

function isDispatchAt(
  dispatch: RecordedDispatch,
  current: InspectionReadPoint,
  target: InspectionTarget
): boolean {
  if (dispatch.kind === 'available')
    return (
      sameTarget(dispatch.before.point.target, target) &&
      sameTarget(dispatch.after.point.target, target) &&
      dispatch.after.point.revision <= current.revision
    )
  const { point } = dispatch.result
  return (
    sameTarget(dispatch.result.target, target) &&
    (point === null ||
      (sameTarget(point.target, target) &&
        point.kind === 'transaction' &&
        point.transactionId === dispatch.id))
  )
}

function dispatchesMatchCurrent(
  dispatches: readonly RecordedDispatch[],
  current: InspectionReadPoint,
  target: InspectionTarget
): boolean {
  const lastId = lastDispatchId(current)
  const ids = new Set<number>()
  for (const dispatch of dispatches) {
    if (ids.has(dispatch.id) || dispatch.id > lastId || !isDispatchAt(dispatch, current, target))
      return false
    ids.add(dispatch.id)
  }
  return true
}

const recordingKeys = [
  'format',
  'version',
  'id',
  'createdAt',
  'versions',
  'origin',
  'editor',
  'limits',
  'current',
  'dispatches',
  'omissions'
]

function isHeader(value: Record<string, unknown>): boolean {
  return (
    hasOnlyKeys(value, recordingKeys) &&
    value.format === 'prosemirror-inspector-recording' &&
    value.version === 1 &&
    isNonEmptyString(value.id) &&
    isTimestamp(value.createdAt) &&
    isObject(value.versions) &&
    Object.values(value.versions).every((version) => typeof version === 'string')
  )
}

function isOrigin(value: unknown): value is ProseMirrorRecording['origin'] {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['source', 'target']) &&
    isSource(value.source) &&
    isTarget(value.target) &&
    value.source.id === value.target.sourceId
  )
}

function isEditor(value: unknown): value is ProseMirrorRecording['editor'] {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['label', 'registeredAt', 'capture']) &&
    isNonEmptyString(value.label) &&
    isTimestamp(value.registeredAt) &&
    isCapture(value.capture)
  )
}

function isRecordingLimits(value: unknown): value is ProseMirrorRecording['limits'] {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['maxBytes', 'maxDispatches', 'query']) &&
    isInteger(value.maxBytes, 1) &&
    value.maxBytes <= RECORDING_MAX_BYTES &&
    isInteger(value.maxDispatches, 1) &&
    value.maxDispatches <= RECORDING_MAX_DISPATCHES &&
    isLimits(value.query)
  )
}

function isOmissions(value: unknown): value is ProseMirrorRecording['omissions'] {
  return (
    Array.isArray(value) &&
    value.length <= 200 &&
    value.every(
      (entry) =>
        isObject(entry) &&
        hasOnlyKeys(entry, ['scope', 'reason']) &&
        isNonEmptyString(entry.scope) &&
        isNonEmptyString(entry.reason)
    )
  )
}

function isRecording(value: unknown): value is ProseMirrorRecording {
  return (
    isObject(value) &&
    isHeader(value) &&
    isOrigin(value.origin) &&
    isEditor(value.editor) &&
    isRecordingLimits(value.limits) &&
    isRecordedPoint(value.current) &&
    sameTarget(value.current.point.target, value.origin.target) &&
    Array.isArray(value.dispatches) &&
    value.dispatches.length <= value.limits.maxDispatches &&
    value.dispatches.every(isDispatch) &&
    dispatchesMatchCurrent(value.dispatches, value.current.point, value.origin.target) &&
    isOmissions(value.omissions)
  )
}

function freeze(value: unknown): void {
  if (value === null || typeof value !== 'object') return
  for (const entry of Object.values(value)) freeze(entry)
  Object.freeze(value)
}

/** Validates a JSON string or plain JSON object. Getters, opaque objects, and mixed target/point results are rejected. */
export function parseProseMirrorRecording(input: unknown): ProseMirrorRecording {
  let parsed: unknown = input
  if (typeof input === 'string') {
    if (new TextEncoder().encode(input).length > RECORDING_MAX_BYTES)
      throw new Error('Recording exceeds the 2 MB import limit.')
    parsed = JSON.parse(input)
  }
  const serialized = serializeInspectionValue(parsed, {
    maxBytes: RECORDING_MAX_BYTES,
    maxDepth: 64,
    maxNodes: 200_000,
    maxItems: 10_000,
    maxStringLength: 128_000
  })
  if (serialized.kind !== 'available')
    throw new Error(`Invalid recording data: ${serialized.reason}`)
  if (!isRecording(serialized.value))
    throw new Error('Invalid recording format, version, scope, or target/read-point relationship.')
  const size = new TextEncoder().encode(JSON.stringify(serialized.value)).length
  if (size > serialized.value.limits.maxBytes)
    throw new Error('Recording exceeds its declared total byte limit.')
  freeze(serialized.value)
  return serialized.value
}
