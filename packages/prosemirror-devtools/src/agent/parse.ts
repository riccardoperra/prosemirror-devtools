import { serializeInspectionValue } from '../inspection/serialization'
import type {
  InspectionAt,
  InspectionLimits,
  InspectionQuery,
  InspectionQueryRequest,
  InspectionReadPoint,
  InspectionReadRequest,
  InspectionTarget
} from '../inspection/types'
import { queryFields } from './schemas'
import type { InspectionAssertion, InspectionPredicate } from './validation'

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] }
type QueryOf<Kind extends InspectionQuery['kind']> = Extract<InspectionQuery, { kind: Kind }>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function expectObject(value: unknown): Record<string, unknown> {
  if (!isObject(value)) throw new TypeError('Expected an object.')
  return value
}

export function expectFields(input: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new TypeError('Unexpected request field.')
  }
}

function expectString(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024) {
    throw new TypeError('Expected a nonempty string of at most 1024 characters.')
  }
  return value
}

function expectInteger(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('Expected a nonnegative safe integer.')
  }
  return value
}

function parseTarget(value: unknown): InspectionTarget {
  const input = expectObject(value)
  expectFields(input, ['sourceId', 'editorId', 'sessionId', 'generation'])
  return {
    sourceId: expectString(input.sourceId),
    editorId: expectString(input.editorId),
    sessionId: expectString(input.sessionId),
    generation: expectInteger(input.generation)
  }
}

function parsePhase(value: unknown): 'before' | 'after' {
  if (value !== 'before' && value !== 'after') throw new TypeError('Expected before or after.')
  return value
}

function parseAt(value: unknown): InspectionAt {
  const input = expectObject(value)
  if (input.kind === 'current') {
    expectFields(input, ['kind'])
    return { kind: 'current' }
  }
  if (input.kind === 'transaction') {
    expectFields(input, ['kind', 'id', 'phase'])
    const id = expectInteger(input.id)
    return input.phase === undefined
      ? { kind: 'transaction', id }
      : { kind: 'transaction', id, phase: parsePhase(input.phase) }
  }
  throw new TypeError('Unknown observation point.')
}

function parsePoint(value: unknown): InspectionReadPoint {
  const input = expectObject(value)
  const base = { target: parseTarget(input.target), revision: expectInteger(input.revision) }
  if (input.kind === 'live') {
    expectFields(input, [
      'kind',
      'target',
      'revision',
      'stateId',
      'dispatchId',
      'diagnosticsVersion'
    ])
    return {
      ...base,
      kind: 'live',
      stateId: expectInteger(input.stateId),
      dispatchId: expectInteger(input.dispatchId),
      diagnosticsVersion:
        input.diagnosticsVersion === null ? null : expectInteger(input.diagnosticsVersion)
    }
  }
  if (input.kind === 'transaction') {
    expectFields(input, ['kind', 'target', 'revision', 'transactionId', 'phase'])
    return {
      ...base,
      kind: 'transaction',
      transactionId: expectInteger(input.transactionId),
      phase: parsePhase(input.phase)
    }
  }
  throw new TypeError('Unknown read point.')
}

function isQueryKind(kind: unknown): kind is InspectionQuery['kind'] {
  return typeof kind === 'string' && Object.hasOwn(queryFields, kind)
}

function parseDocumentQuery(input: Record<string, unknown>): QueryOf<'document'> {
  const query: Mutable<QueryOf<'document'>> = { kind: 'document' }
  if (input.from !== undefined) query.from = expectInteger(input.from)
  if (input.to !== undefined) query.to = expectInteger(input.to)
  return query
}

function parseTransactionsQuery(input: Record<string, unknown>): QueryOf<'transactions'> {
  const status = input.applicationStatus
  if (
    status !== undefined &&
    status !== 'applied' &&
    status !== 'filtered' &&
    status !== 'unknown'
  ) {
    throw new TypeError('Unknown transaction status.')
  }
  const query: Mutable<QueryOf<'transactions'>> = { kind: 'transactions' }
  if (input.afterId !== undefined) query.afterId = expectInteger(input.afterId)
  if (input.beforeId !== undefined) query.beforeId = expectInteger(input.beforeId)
  if (status !== undefined) query.applicationStatus = status
  return query
}

function parseEventsQuery(input: Record<string, unknown>): QueryOf<'events'> {
  const query: Mutable<QueryOf<'events'>> = { kind: 'events' }
  if (input.afterId !== undefined) query.afterId = expectInteger(input.afterId)
  if (input.name !== undefined) query.name = expectString(input.name)
  return query
}

function parseQuery(value: unknown): InspectionQuery {
  const input = expectObject(value)
  const kind = input.kind
  if (!isQueryKind(kind)) throw new TypeError('Unknown inspection query.')
  expectFields(input, ['kind', ...Object.keys(queryFields[kind])])
  switch (kind) {
    case 'document':
      return parseDocumentQuery(input)
    case 'transactions':
      return parseTransactionsQuery(input)
    case 'transaction':
      return { kind, id: expectInteger(input.id) }
    case 'contribution':
      return { kind, id: expectString(input.id) }
    case 'events':
      return parseEventsQuery(input)
    default:
      return { kind }
  }
}

function parseLimits(value: unknown): Partial<InspectionLimits> {
  const input = expectObject(value)
  const parsed: Mutable<Partial<InspectionLimits>> = {}
  const allowed = [
    'maxItems',
    'maxDepth',
    'maxNodes',
    'maxStringLength',
    'maxBytes'
  ] satisfies (keyof InspectionLimits)[]
  expectFields(input, allowed)
  for (const key of allowed) {
    if (input[key] !== undefined) {
      const limit = expectInteger(input[key])
      if (limit === 0) throw new TypeError('Inspection limits must be positive.')
      parsed[key] = limit
    }
  }
  return parsed
}

export function parseInspectRequest(value: unknown): InspectionQueryRequest {
  const input = expectObject(value)
  expectFields(input, ['target', 'query', 'at', 'limits'])
  const request: Mutable<InspectionQueryRequest> = {
    target: parseTarget(input.target),
    query: parseQuery(input.query)
  }
  if (input.at !== undefined) request.at = parseAt(input.at)
  if (input.limits !== undefined) request.limits = parseLimits(input.limits)
  return request
}

export function parseReadRequest(value: unknown): InspectionReadRequest {
  const input = expectObject(value)
  expectFields(input, ['point', 'query', 'limits'])
  const request: Mutable<InspectionReadRequest> = {
    point: parsePoint(input.point),
    query: parseQuery(input.query)
  }
  if (input.limits !== undefined) request.limits = parseLimits(input.limits)
  return request
}

function parsePredicate(value: unknown): InspectionPredicate {
  const input = expectObject(value)
  expectFields(input, input.kind === 'exists' ? ['kind'] : ['kind', 'expected'])
  switch (input.kind) {
    case 'exists':
      return { kind: 'exists' }
    case 'equals': {
      const expected = serializeInspectionValue(input.expected)
      if (expected.kind !== 'available') throw new TypeError(expected.reason)
      return { kind: 'equals', expected: expected.value }
    }
    case 'contains':
      return { kind: 'contains', expected: expectString(input.expected) }
    case 'at-least':
      if (typeof input.expected !== 'number' || !Number.isFinite(input.expected))
        throw new TypeError('Expected a finite number.')
      return { kind: 'at-least', expected: input.expected }
    default:
      throw new TypeError('Unknown assertion predicate.')
  }
}

function parsePath(value: unknown): readonly (string | number)[] {
  if (!Array.isArray(value) || value.length > 64)
    throw new TypeError('Expected a path of at most 64 segments.')
  return value.map((segment: unknown) =>
    typeof segment === 'string' ? expectString(segment) : expectInteger(segment)
  )
}

export function parseAssertion(value: unknown): InspectionAssertion {
  const input = expectObject(value)
  expectFields(input, ['path', 'predicate', 'completeness', 'requiredEvidence'])
  const path = input.path === undefined ? [] : parsePath(input.path)
  if (input.completeness !== 'value' && input.completeness !== 'capture') {
    throw new TypeError('Choose value or capture completeness explicitly.')
  }
  const required = input.requiredEvidence
  if (required !== undefined && (!Array.isArray(required) || required.length > 32)) {
    throw new TypeError('Expected at most 32 required evidence paths.')
  }
  const assertion: Mutable<InspectionAssertion> = {
    path,
    predicate: parsePredicate(input.predicate),
    completeness: input.completeness
  }
  if (required !== undefined) assertion.requiredEvidence = required.map(parsePath)
  return assertion
}
