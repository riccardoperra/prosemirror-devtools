import type { InspectionQuery, InspectionReadPoint, InspectionTarget } from '../inspection/types'

export function sameTarget(left: InspectionTarget, right: InspectionTarget): boolean {
  return (
    left.sourceId === right.sourceId &&
    left.editorId === right.editorId &&
    left.sessionId === right.sessionId &&
    left.generation === right.generation
  )
}

export function samePoint(left: InspectionReadPoint, right: InspectionReadPoint): boolean {
  if (
    !sameTarget(left.target, right.target) ||
    left.revision !== right.revision ||
    left.kind !== right.kind
  )
    return false
  return left.kind === 'live' && right.kind === 'live'
    ? left.stateId === right.stateId &&
        left.dispatchId === right.dispatchId &&
        left.diagnosticsVersion === right.diagnosticsVersion
    : left.kind === 'transaction' &&
        right.kind === 'transaction' &&
        left.transactionId === right.transactionId &&
        left.phase === right.phase
}

function queryParameters(query: InspectionQuery): readonly (string | number | null)[] {
  switch (query.kind) {
    case 'document':
      return [query.kind, query.from ?? null, query.to ?? null]
    case 'transactions':
      return [
        query.kind,
        query.afterId ?? null,
        query.beforeId ?? null,
        query.applicationStatus ?? null
      ]
    case 'transaction':
    case 'contribution':
      return [query.kind, query.id]
    case 'events':
      return [query.kind, query.afterId ?? null, query.name ?? null]
    default:
      return [query.kind]
  }
}

export function sameQuery(left: InspectionQuery, right: InspectionQuery): boolean {
  const leftParameters = queryParameters(left)
  const rightParameters = queryParameters(right)
  return (
    leftParameters.length === rightParameters.length &&
    leftParameters.every((value, index) => value === rightParameters[index])
  )
}

export function lastDispatchId(point: InspectionReadPoint): number {
  return point.kind === 'live' ? point.dispatchId : point.transactionId
}
