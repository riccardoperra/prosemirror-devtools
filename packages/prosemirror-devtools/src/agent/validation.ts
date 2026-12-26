import type { SerializedValue } from '../core/types'
import type { InspectionResult, InspectionVerdict } from '../inspection/types'

export type InspectionPredicate =
  | { readonly kind: 'equals'; readonly expected: SerializedValue }
  | { readonly kind: 'contains'; readonly expected: string }
  | { readonly kind: 'at-least'; readonly expected: number }
  | { readonly kind: 'exists' }

export type InspectionValuePath = readonly (string | number)[]

export interface InspectionAssertion {
  readonly path: InspectionValuePath
  readonly requiredEvidence?: readonly InspectionValuePath[]
  readonly predicate: InspectionPredicate
  readonly completeness: 'value' | 'capture'
}

function sameValue(left: SerializedValue, right: SerializedValue): boolean {
  if (left === right) return true
  if (left === null || right === null || typeof left !== typeof right) return false
  if (Array.isArray(left)) {
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => sameValue(value, right[index] ?? null))
    )
  }
  if (Array.isArray(right) || typeof left !== 'object' || typeof right !== 'object') {
    return false
  }
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) => Object.hasOwn(right, key) && sameValue(left[key] ?? null, right[key] ?? null)
    )
  )
}

type SelectedValue =
  | { readonly kind: 'found'; readonly value: SerializedValue }
  | { readonly kind: 'missing'; readonly reason: string }

function describeValue(value: SerializedValue): string {
  if (Array.isArray(value)) return `an array of ${value.length} items`
  if (value === null) return 'null'
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`
}

function selectValue(value: SerializedValue, path: readonly (string | number)[]): SelectedValue {
  let current = value
  for (const [index, segment] of path.entries()) {
    let next: SerializedValue | undefined
    if (Array.isArray(current)) {
      if (typeof segment === 'number' && Number.isInteger(segment) && segment >= 0) {
        next = current[segment]
      }
    } else if (
      current !== null &&
      typeof current === 'object' &&
      typeof segment === 'string' &&
      Object.hasOwn(current, segment)
    ) {
      next = current[segment]
    }
    if (next === undefined) {
      const hint =
        Array.isArray(current) && typeof segment === 'string'
          ? ' Arrays accept only integer indexes.'
          : ''
      return {
        kind: 'missing',
        reason: `The path ${JSON.stringify(path)} does not resolve: segment ${index} (${JSON.stringify(segment)}) is not present in ${describeValue(current)}.${hint}`
      }
    }
    current = next
  }
  return { kind: 'found', value: current }
}

function isRecord(value: SerializedValue): value is { [key: string]: SerializedValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function unavailableEvidence(
  value: SerializedValue,
  paths: readonly InspectionValuePath[]
): InspectionVerdict | null {
  for (const path of paths) {
    const required = selectValue(value, path)
    const evidence = required.kind === 'found' && isRecord(required.value) ? required.value : null
    if (evidence?.kind !== 'available' || !Object.hasOwn(evidence, 'value')) {
      return {
        kind: 'inconclusive',
        reason:
          typeof evidence?.reason === 'string'
            ? evidence.reason
            : 'A required nested evidence projection is unavailable.',
        missing: [`evidence:${JSON.stringify(path)}`]
      }
    }
  }
  return null
}

function satisfiesPredicate(value: SerializedValue, predicate: InspectionPredicate): boolean {
  switch (predicate.kind) {
    case 'exists':
      return true
    case 'equals':
      return sameValue(value, predicate.expected)
    case 'contains':
      return typeof value === 'string' && value.includes(predicate.expected)
    case 'at-least':
      return typeof value === 'number' && value >= predicate.expected
  }
}

export function evaluateProseMirrorInspection(
  result: InspectionResult,
  assertion: InspectionAssertion
): InspectionVerdict {
  if (result.kind !== 'available') {
    return { kind: 'inconclusive', reason: result.reason, missing: [result.kind] }
  }
  if (result.point === null) {
    return {
      kind: 'inconclusive',
      reason: 'The result has no observation point.',
      missing: ['point']
    }
  }
  const { coverage } = result
  if (coverage.truncated || (assertion.completeness === 'capture' && !coverage.complete)) {
    return {
      kind: 'inconclusive',
      reason: 'The evidence required by this assertion is incomplete.',
      missing: coverage.truncated ? ['untruncated-value'] : ['complete-capture']
    }
  }
  const unavailable = unavailableEvidence(result.value, assertion.requiredEvidence ?? [])
  if (unavailable) return unavailable
  const selected = selectValue(result.value, assertion.path)
  const evidence = [result.point]
  if (selected.kind === 'missing') {
    return { kind: 'failed', reason: selected.reason, evidence }
  }
  return satisfiesPredicate(selected.value, assertion.predicate)
    ? { kind: 'passed', evidence }
    : { kind: 'failed', reason: 'The observed value does not satisfy the expectation.', evidence }
}
