import { defaultInspectionLimits, resolveInspectionLimits } from '../inspection/serialization'
import type { CaptureProfile, CaptureBudgets, CaptureGap } from '../inspection/types'

const defaultRetentionLimit = 200
const maximumRetentionLimit = 10_000
const defaultBoundedBudgets: CaptureBudgets = {
  transactions: 200,
  events: defaultRetentionLimit,
  decorations: defaultRetentionLimit,
  nodeViews: defaultRetentionLimit,
  projections: defaultInspectionLimits,
  gaps: defaultRetentionLimit
}

export function createBoundedCaptureProfile(budgets: Partial<CaptureBudgets> = {}): CaptureProfile {
  return resolveCaptureProfile({
    profile: { kind: 'bounded', budgets: { ...defaultBoundedBudgets, ...budgets } }
  })
}

export function resolveRetentionLimit(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultRetentionLimit
  return Math.max(1, Math.min(maximumRetentionLimit, Math.floor(value)))
}

function resolveTransactionBudget(transactions: number | null): number | null {
  return transactions === null || !Number.isFinite(transactions)
    ? null
    : Math.max(1, Math.floor(transactions))
}

export function resolveCaptureProfile({
  profile,
  transactionLimit
}: {
  profile?: 'bounded' | CaptureProfile | undefined
  transactionLimit?: number | null | undefined
}): CaptureProfile {
  const supplied = profile === 'bounded' ? createBoundedCaptureProfile() : profile
  const budgets = supplied?.budgets
  const transactions =
    transactionLimit === undefined ? (budgets?.transactions ?? null) : transactionLimit
  return {
    kind: supplied?.kind ?? (transactions === null ? 'unbounded' : 'bounded'),
    budgets: {
      transactions: resolveTransactionBudget(transactions),
      events: resolveRetentionLimit(budgets?.events),
      decorations: resolveRetentionLimit(budgets?.decorations),
      nodeViews: resolveRetentionLimit(budgets?.nodeViews),
      projections: resolveInspectionLimits(budgets?.projections),
      gaps: resolveRetentionLimit(budgets?.gaps)
    }
  }
}

export function appendCaptureGap(
  gaps: readonly CaptureGap[],
  gap: CaptureGap,
  limit: number
): { gaps: readonly CaptureGap[]; omitted: number } {
  const merged: CaptureGap[] = []
  for (const next of [...gaps, gap].sort(
    (left, right) => left.firstDispatchId - right.firstDispatchId
  )) {
    const previous = merged.at(-1)
    if (
      previous &&
      previous.reason === next.reason &&
      previous.lastDispatchId + 1 === next.firstDispatchId
    ) {
      merged[merged.length - 1] = {
        ...previous,
        lastDispatchId: next.lastDispatchId,
        stateAfterId: next.stateAfterId
      }
    } else {
      merged.push(next)
    }
  }
  return { gaps: merged.slice(-limit), omitted: Math.max(0, merged.length - limit) }
}
