import { isSerializedValue } from '../core/snapshots'
import type {
  CaptureGap,
  CaptureProfile,
  CaptureStatus,
  InspectionCoverage,
  InspectionLimits,
  InspectionQuery,
  InspectionReadPoint,
  InspectionResult,
  InspectionSource,
  InspectionTarget
} from '../inspection/types'

type Fields = Record<string, unknown>
export type UnavailablePinResult = Exclude<
  InspectionResult<InspectionReadPoint>,
  { readonly kind: 'available' }
>

export function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function hasOnlyKeys(value: Fields, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

export function isInteger(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
}

export function isTimestamp(value: unknown): value is number {
  return isInteger(value) && value <= 8_640_000_000_000_000
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isOptionalInteger(value: unknown): boolean {
  return value === undefined || isInteger(value)
}

export function isTarget(value: unknown): value is InspectionTarget {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['sourceId', 'editorId', 'sessionId', 'generation']) &&
    isNonEmptyString(value.sourceId) &&
    isNonEmptyString(value.editorId) &&
    isNonEmptyString(value.sessionId) &&
    isInteger(value.generation, 1)
  )
}

export function isSource(value: unknown): value is InspectionSource {
  return (
    isObject(value) &&
    isNonEmptyString(value.id) &&
    ((value.kind === 'live' && hasOnlyKeys(value, ['kind', 'id'])) ||
      (value.kind === 'offline' &&
        isNonEmptyString(value.recordingId) &&
        hasOnlyKeys(value, ['kind', 'id', 'recordingId'])))
  )
}

export function isPoint(value: unknown): value is InspectionReadPoint {
  if (!isObject(value) || !isTarget(value.target) || !isInteger(value.revision)) return false
  if (value.kind === 'live')
    return (
      hasOnlyKeys(value, [
        'kind',
        'target',
        'revision',
        'stateId',
        'dispatchId',
        'diagnosticsVersion'
      ]) &&
      isInteger(value.stateId, 1) &&
      isInteger(value.dispatchId) &&
      (value.diagnosticsVersion === null || isInteger(value.diagnosticsVersion))
    )
  return (
    value.kind === 'transaction' &&
    hasOnlyKeys(value, ['kind', 'target', 'revision', 'transactionId', 'phase']) &&
    isInteger(value.transactionId, 1) &&
    (value.phase === 'before' || value.phase === 'after')
  )
}

export function isLimits(value: unknown): value is InspectionLimits {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['maxItems', 'maxDepth', 'maxNodes', 'maxStringLength', 'maxBytes']) &&
    isInteger(value.maxItems, 1) &&
    isInteger(value.maxDepth, 1) &&
    isInteger(value.maxNodes, 1) &&
    isInteger(value.maxStringLength, 1) &&
    isInteger(value.maxBytes, 1)
  )
}

function isGap(value: unknown): value is CaptureGap {
  return (
    isObject(value) &&
    hasOnlyKeys(value, [
      'reason',
      'firstDispatchId',
      'lastDispatchId',
      'stateBeforeId',
      'stateAfterId'
    ]) &&
    (value.reason === 'paused' || value.reason === 'evicted' || value.reason === 'cleared') &&
    isInteger(value.firstDispatchId, 1) &&
    isInteger(value.lastDispatchId, value.firstDispatchId) &&
    isInteger(value.stateBeforeId, 1) &&
    isInteger(value.stateAfterId, 1)
  )
}

function isProfile(value: unknown): value is CaptureProfile {
  if (
    !isObject(value) ||
    !hasOnlyKeys(value, ['kind', 'budgets']) ||
    (value.kind !== 'bounded' && value.kind !== 'unbounded') ||
    !isObject(value.budgets)
  )
    return false
  const budgets = value.budgets
  return (
    hasOnlyKeys(budgets, [
      'transactions',
      'events',
      'decorations',
      'nodeViews',
      'projections',
      'gaps'
    ]) &&
    (budgets.transactions === null || isInteger(budgets.transactions, 1)) &&
    isInteger(budgets.events, 1) &&
    isInteger(budgets.decorations, 1) &&
    isInteger(budgets.nodeViews, 1) &&
    isInteger(budgets.gaps, 1) &&
    isLimits(budgets.projections)
  )
}

export function isCapture(value: unknown): value is CaptureStatus {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['kind', 'profile', 'gaps', 'omittedGapCount']) &&
    (value.kind === 'recording' || value.kind === 'paused') &&
    isProfile(value.profile) &&
    Array.isArray(value.gaps) &&
    value.gaps.every(isGap) &&
    isInteger(value.omittedGapCount)
  )
}

function isCoverage(value: unknown): value is InspectionCoverage {
  return (
    isObject(value) &&
    hasOnlyKeys(value, ['complete', 'gaps', 'truncated', 'limits', 'notes']) &&
    typeof value.complete === 'boolean' &&
    Array.isArray(value.gaps) &&
    value.gaps.every(isGap) &&
    typeof value.truncated === 'boolean' &&
    isLimits(value.limits) &&
    Array.isArray(value.notes) &&
    value.notes.every((note) => typeof note === 'string')
  )
}

function isResultBase(value: unknown): value is Fields & {
  target: InspectionTarget
  point: InspectionReadPoint | null
  coverage: InspectionCoverage
} {
  return (
    isObject(value) &&
    isTarget(value.target) &&
    (value.point === null || isPoint(value.point)) &&
    isCoverage(value.coverage)
  )
}

function isUnavailable(value: Fields): boolean {
  return (
    (value.kind === 'unsupported' ||
      value.kind === 'disabled' ||
      value.kind === 'unobserved' ||
      value.kind === 'expired' ||
      value.kind === 'error') &&
    isNonEmptyString(value.reason) &&
    hasOnlyKeys(value, ['kind', 'reason', 'target', 'point', 'coverage'])
  )
}

export function isResult(value: unknown): value is InspectionResult {
  return (
    isResultBase(value) &&
    (value.kind === 'available'
      ? hasOnlyKeys(value, ['kind', 'value', 'target', 'point', 'coverage']) &&
        isSerializedValue(value.value)
      : isUnavailable(value))
  )
}

export function isPinResult(value: unknown): value is UnavailablePinResult {
  return isResultBase(value) && isUnavailable(value)
}

const isParameterless = (value: Fields): boolean => hasOnlyKeys(value, ['kind'])

const queryGuards = {
  document: (value) =>
    hasOnlyKeys(value, ['kind', 'from', 'to']) &&
    isOptionalInteger(value.from) &&
    isOptionalInteger(value.to),
  transactions: (value) =>
    hasOnlyKeys(value, ['kind', 'afterId', 'beforeId', 'applicationStatus']) &&
    isOptionalInteger(value.afterId) &&
    isOptionalInteger(value.beforeId) &&
    (value.applicationStatus === undefined ||
      value.applicationStatus === 'applied' ||
      value.applicationStatus === 'filtered' ||
      value.applicationStatus === 'unknown'),
  transaction: (value) => hasOnlyKeys(value, ['kind', 'id']) && isInteger(value.id, 1),
  contribution: (value) => hasOnlyKeys(value, ['kind', 'id']) && isNonEmptyString(value.id),
  events: (value) =>
    hasOnlyKeys(value, ['kind', 'afterId', 'name']) &&
    isOptionalInteger(value.afterId) &&
    (value.name === undefined || typeof value.name === 'string'),
  selection: isParameterless,
  contributions: isParameterless,
  capabilities: isParameterless,
  decorations: isParameterless,
  nodeViews: isParameterless,
  schema: isParameterless,
  plugins: isParameterless
} satisfies Record<InspectionQuery['kind'], (value: Fields) => boolean>

function isQueryKind(kind: unknown): kind is InspectionQuery['kind'] {
  return typeof kind === 'string' && Object.hasOwn(queryGuards, kind)
}

export function isQuery(value: unknown): value is InspectionQuery {
  return isObject(value) && isQueryKind(value.kind) && queryGuards[value.kind](value)
}
