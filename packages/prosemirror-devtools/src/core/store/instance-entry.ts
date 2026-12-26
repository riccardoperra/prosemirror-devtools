import type { EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

import type {
  CaptureGap,
  CaptureProfile,
  CaptureStatus,
  InspectionTarget,
  ProseMirrorInspector
} from '../../inspection/types'
import { appendCaptureGap, resolveCaptureProfile } from '../capture'
import type { DevtoolsDiagnosticsController } from '../diagnostics'
import type {
  RegisterProseMirrorInstanceOptions,
  RegisteredProseMirrorInstance,
  TransactionRecord
} from '../types'
import { readPluginTimingSummaries, type PluginTimingAggregates } from './plugin-timings'

export type InternalRegistrationOptions = Omit<RegisterProseMirrorInstanceOptions, 'sessionId'> & {
  sessionId: string
}

export type RemovedRecordReason = 'evicted' | 'cleared'

function resolveTransactionLimit(
  value: number | null | undefined,
  fallback: number | null
): number | null {
  if (value === undefined) return fallback
  if (value === null || !Number.isFinite(value)) return null
  return Math.max(1, Math.floor(value))
}

function resolveInitialCaptureProfile(options: InternalRegistrationOptions): CaptureProfile {
  const resolved = resolveCaptureProfile({
    profile: options.captureProfile,
    transactionLimit: options.transactionLimit
  })
  if (options.captureProfile !== undefined) return resolved
  return {
    ...resolved,
    budgets: { ...resolved.budgets, ...options.diagnostics?.getBudgets?.() }
  }
}

function sortedInsertionIndex(transactions: readonly TransactionRecord[], id: number): number {
  let low = 0
  let high = transactions.length
  while (low < high) {
    const middle = (low + high) >>> 1
    const middleRecord = transactions[middle]
    if (middleRecord !== undefined && middleRecord.id <= id) {
      low = middle + 1
    } else {
      high = middle
    }
  }
  return low
}

function createInstanceSnapshot(entry: InstanceEntry): RegisteredProseMirrorInstance {
  const snapshot: RegisteredProseMirrorInstance = {
    id: entry.id,
    label: entry.label,
    view: entry.view,
    registeredAt: entry.registeredAt,
    updatedAt: entry.updatedAt,
    dispatchCount: entry.dispatchCount,
    transactionLimit: entry.transactionLimit,
    transactions: entry.transactions,
    pluginTimings: readPluginTimingSummaries(entry.pluginTimings),
    inspection: {
      target: entry.target,
      revision: entry.revision,
      capture: entry.capture,
      inspectors: entry.inspectors,
      getState: entry.getState
    }
  }
  if (entry.diagnostics) snapshot.diagnostics = entry.diagnostics
  return snapshot
}

export class InstanceEntry {
  readonly id: string
  readonly sessionId: string
  readonly view: EditorView
  readonly registeredAt: number
  readonly target: InspectionTarget
  readonly pluginTimings: PluginTimingAggregates
  label: string
  updatedAt: number
  dispatchCount = 0
  transactionLimit: number | null
  registrationCount = 1
  transactions: TransactionRecord[] = []
  revision = 0
  capture: CaptureStatus
  inspectors: readonly ProseMirrorInspector[]
  getState: () => EditorState
  diagnostics: DevtoolsDiagnosticsController | undefined
  releaseDiagnostics: (() => void) | undefined
  snapshot: RegisteredProseMirrorInstance

  constructor({
    options,
    target,
    pluginTimings,
    registeredAt
  }: {
    options: InternalRegistrationOptions
    target: InspectionTarget
    pluginTimings: PluginTimingAggregates
    registeredAt: number
  }) {
    const profile = resolveInitialCaptureProfile(options)
    this.id = options.id
    this.sessionId = options.sessionId
    this.label = options.label ?? options.id
    this.view = options.view
    this.registeredAt = registeredAt
    this.updatedAt = registeredAt
    this.transactionLimit = profile.budgets.transactions
    this.target = target
    this.capture = { kind: 'recording', profile, gaps: [], omittedGapCount: 0 }
    this.inspectors = options.inspectors ?? []
    this.getState = options.getState ?? (() => options.view.state)
    this.pluginTimings = pluginTimings
    this.diagnostics = options.diagnostics
    this.snapshot = createInstanceSnapshot(this)
  }

  refresh(): void {
    this.snapshot = createInstanceSnapshot(this)
  }

  commitRevision(): void {
    this.revision += 1
    this.refresh()
  }

  nextDispatchId(): number {
    this.dispatchCount += 1
    return this.dispatchCount
  }

  touch(): void {
    this.updatedAt = Date.now()
  }

  reconfigure(options: InternalRegistrationOptions): boolean {
    const label = options.label ?? this.label
    const labelChanged = label !== this.label
    this.label = label
    this.transactionLimit = resolveTransactionLimit(options.transactionLimit, this.transactionLimit)
    if (options.captureProfile !== undefined || options.transactionLimit !== undefined) {
      const profile = resolveCaptureProfile({
        profile: options.captureProfile ?? this.capture.profile,
        transactionLimit: options.transactionLimit
      })
      this.capture = { ...this.capture, profile }
      this.transactionLimit = profile.budgets.transactions
    }
    if (options.inspectors !== undefined) this.inspectors = options.inspectors
    if (options.getState !== undefined) this.getState = options.getState
    this.registrationCount += 1
    if (options.diagnostics && options.diagnostics !== this.diagnostics) {
      this.releaseDiagnostics?.()
      this.releaseDiagnostics = undefined
      this.diagnostics = options.diagnostics
    }
    return labelChanged
  }

  setCapturePaused(paused: boolean): boolean {
    const kind = paused ? 'paused' : 'recording'
    if (this.capture.kind === kind) return false
    this.capture = { ...this.capture, kind }
    this.diagnostics?.setCapturePaused?.(paused)
    return true
  }

  dropRegistration(): boolean {
    this.registrationCount -= 1
    return this.registrationCount <= 0
  }

  appendGap(gap: CaptureGap): void {
    const next = appendCaptureGap(this.capture.gaps, gap, this.capture.profile.budgets.gaps)
    this.capture = {
      ...this.capture,
      gaps: next.gaps,
      omittedGapCount: this.capture.omittedGapCount + next.omitted
    }
  }

  appendRemovedRecordGaps(
    records: readonly TransactionRecord[],
    reason: RemovedRecordReason
  ): void {
    for (const record of records) {
      this.appendGap({
        reason,
        firstDispatchId: record.id,
        lastDispatchId: record.id,
        stateBeforeId: record.inspection?.stateBeforeId ?? 0,
        stateAfterId: record.inspection?.stateAfterId ?? 0
      })
    }
  }

  takeOverflow(): TransactionRecord[] {
    if (this.transactionLimit === null || this.transactions.length <= this.transactionLimit) {
      return []
    }
    const overflow = this.transactions.slice(0, this.transactions.length - this.transactionLimit)
    this.transactions = this.transactions.slice(-this.transactionLimit)
    return overflow
  }

  /** Nested dispatches finish inside-out, so a record can arrive before an earlier id. */
  insertTransaction(record: TransactionRecord): TransactionRecord[] {
    const transactions = [...this.transactions]
    const latest = transactions.at(-1)
    if (!latest || latest.id < record.id) {
      transactions.push(record)
    } else {
      transactions.splice(sortedInsertionIndex(transactions, record.id), 0, record)
    }
    const overflow =
      this.transactionLimit === null ? 0 : Math.max(0, transactions.length - this.transactionLimit)
    const evicted = transactions.splice(0, overflow)
    this.transactions = transactions
    return evicted
  }
}
