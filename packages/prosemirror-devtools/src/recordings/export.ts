import { resolveInspectionLimits } from '../inspection/serialization'
import type {
  InspectionEditor,
  InspectionLimits,
  InspectionQuery,
  InspectionReadPoint,
  InspectionResult,
  InspectionTarget,
  ProseMirrorInspectionClient
} from '../inspection/types'
import type { UnavailablePinResult } from './guards'
import { lastDispatchId, samePoint, sameTarget } from './identity'
import type {
  ExportProseMirrorRecordingOptions,
  ProseMirrorRecording,
  RecordedDispatch,
  RecordedQuery
} from './types'
import { RECORDING_MAX_BYTES, RECORDING_MAX_DISPATCHES } from './types'
import { parseProseMirrorRecording } from './validation'

const currentQueries: readonly InspectionQuery[] = [
  { kind: 'document' },
  { kind: 'selection' },
  { kind: 'contributions' },
  { kind: 'schema' },
  { kind: 'plugins' },
  { kind: 'events' },
  { kind: 'decorations' },
  { kind: 'nodeViews' },
  { kind: 'capabilities' },
  { kind: 'transactions' }
]
const historicalQueries: readonly InspectionQuery[] = [
  { kind: 'document' },
  { kind: 'selection' },
  { kind: 'contributions' }
]
const budgetReason = 'Omitted because the total recording byte limit was reached.'

interface Omission {
  scope: string
  reason: string
}

interface CaptureRequest {
  readonly point: InspectionReadPoint
  readonly queries: readonly InspectionQuery[]
  readonly output: RecordedQuery[]
  readonly scope: string
}

interface RecordingDraft {
  readonly client: ProseMirrorInspectionClient
  readonly target: InspectionTarget
  readonly queryLimits: InspectionLimits
  readonly maxBytes: number
  readonly envelope: ProseMirrorRecording
  readonly omissions: Omission[]
  readonly dispatches: RecordedDispatch[]
}

function bytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

function resolveMaxBytes(maxBytes: number): number {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 8_000 || maxBytes > RECORDING_MAX_BYTES)
    throw new Error('Recording maxBytes must be a whole number from 8000 to 2000000.')
  return maxBytes
}

function findEditor(options: ExportProseMirrorRecordingOptions): InspectionEditor {
  const editor = options.client
    .listEditors()
    .find((entry) => sameTarget(entry.target, options.target))
  if (!editor) throw new Error('The export target is not present in this inspection source.')
  return editor
}

function pinCurrent(options: ExportProseMirrorRecordingOptions): InspectionReadPoint {
  const current = options.client.pin({ target: options.target })
  if (current.kind !== 'available') throw new Error(current.reason)
  if (
    !sameTarget(current.value.target, options.target) ||
    !sameTarget(current.target, options.target) ||
    current.point === null ||
    !samePoint(current.point, current.value)
  )
    throw new Error('Inspection client returned an incoherent current point.')
  return current.value
}

function selectDispatchIds(requested: readonly number[] | undefined, lastId: number) {
  const ids =
    requested ??
    Array.from(
      { length: Math.min(lastId, RECORDING_MAX_DISPATCHES) },
      (_, index) => Math.max(1, lastId - RECORDING_MAX_DISPATCHES + 1) + index
    )
  if (
    ids.length > RECORDING_MAX_DISPATCHES ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !Number.isSafeInteger(id) || id < 1 || id > lastId)
  )
    throw new Error('Select at most 25 unique, observed dispatch IDs within the current point.')
  return ids
}

function initialOmissions(dispatchCount: number): Omission[] {
  return [
    {
      scope: 'replay',
      reason:
        'This artifact contains query evidence, not executable EditorState, undo branches, provider state, DOM, or a browser action report.'
    },
    {
      scope: 'history',
      reason: `Only the selected ${dispatchCount} dispatch IDs and bounded current query scopes are included. Unselected or expired observations are not reconstructed.`
    },
    {
      scope: 'budget',
      reason:
        'Queries and dispatches that exceed the total byte budget are omitted. A missing query is not evidence that the editor contained no data.'
    }
  ]
}

function partialCoverageReason(result: InspectionResult): string | null {
  if (result.kind !== 'available') return `${result.kind}: ${result.reason}`
  if (!result.coverage.complete || result.coverage.truncated)
    return 'This query has partial or truncated coverage. Its captured coverage describes the limits.'
  return null
}

function isDispatchPoint(
  point: InspectionReadPoint,
  expected: { readonly target: InspectionTarget; readonly id: number; readonly phase: string }
): boolean {
  return (
    sameTarget(point.target, expected.target) &&
    point.kind === 'transaction' &&
    point.transactionId === expected.id &&
    point.phase === expected.phase
  )
}

function createRecordingWriter(draft: RecordingDraft) {
  const { client, target, queryLimits, maxBytes, envelope, omissions, dispatches } = draft
  const omit = (scope: string, reason: string): void => {
    const entry = { scope, reason }
    if (omissions.length < 180 && bytes(envelope) + bytes(entry) + 100 <= maxBytes)
      omissions.push(entry)
  }
  const fits = (additional: unknown): boolean =>
    bytes(envelope) + bytes(additional) + 2_000 <= maxBytes
  const captureQueries = ({ point, queries, output, scope }: CaptureRequest): void => {
    for (const query of queries) {
      if (!fits({ query, result: null })) {
        omit(`${scope}/${query.kind}`, budgetReason)
        continue
      }
      const result = client.read({ point, query, limits: queryLimits })
      if (
        !sameTarget(result.target, point.target) ||
        result.point === null ||
        !samePoint(result.point, point)
      )
        throw new Error('Inspection client returned a result from another target or read point.')
      const captured = { query, result }
      if (!fits(captured)) {
        omit(`${scope}/${query.kind}`, budgetReason)
        continue
      }
      output.push(captured)
      const partial = partialCoverageReason(result)
      if (partial) omit(`${scope}/${query.kind}`, partial)
    }
  }
  const recordUnavailable = (id: number, result: UnavailablePinResult): void => {
    const unavailable = { kind: 'unavailable', id, result } satisfies RecordedDispatch
    if (fits(unavailable)) dispatches.push(unavailable)
    omit(`dispatch/${id}`, `${result.kind}: ${result.reason}`)
  }
  const captureDispatch = (id: number): void => {
    if (!fits({ id })) {
      omit(`dispatch/${id}`, budgetReason)
      return
    }
    const before = client.pin({ target, at: { kind: 'transaction', id, phase: 'before' } })
    const after = client.pin({ target, at: { kind: 'transaction', id, phase: 'after' } })
    if (before.kind !== 'available') {
      recordUnavailable(id, before)
      return
    }
    if (after.kind !== 'available') {
      recordUnavailable(id, after)
      return
    }
    if (
      !isDispatchPoint(before.value, { target, id, phase: 'before' }) ||
      !isDispatchPoint(after.value, { target, id, phase: 'after' })
    )
      throw new Error('Inspection client returned an incoherent dispatch point.')
    const beforeQueries: RecordedQuery[] = []
    const afterQueries: RecordedQuery[] = []
    const recorded: RecordedDispatch = {
      kind: 'available',
      id,
      before: { point: before.value, queries: beforeQueries },
      after: { point: after.value, queries: afterQueries }
    }
    if (!fits(recorded)) {
      omit(`dispatch/${id}`, budgetReason)
      return
    }
    dispatches.push(recorded)
    captureQueries({
      point: before.value,
      queries: historicalQueries,
      output: beforeQueries,
      scope: `dispatch/${id}/before`
    })
    captureQueries({
      point: after.value,
      queries: [...historicalQueries, { kind: 'transaction', id }],
      output: afterQueries,
      scope: `dispatch/${id}/after`
    })
  }
  return { captureQueries, captureDispatch }
}

/** Captures query results at pinned points. The exporter never reads a store, plugin, or EditorView. */
export function exportProseMirrorRecording(
  options: ExportProseMirrorRecordingOptions
): ProseMirrorRecording {
  const maxBytes = resolveMaxBytes(options.maxBytes ?? RECORDING_MAX_BYTES)
  const queryLimits = resolveInspectionLimits(options.queryLimits)
  const editor = findEditor(options)
  const current = pinCurrent(options)
  const ids = selectDispatchIds(options.transactionIds, lastDispatchId(current))
  const omissions = initialOmissions(ids.length)
  const dispatches: RecordedDispatch[] = []
  const currentQueriesCaptured: RecordedQuery[] = []
  const envelope: ProseMirrorRecording = {
    format: 'prosemirror-inspector-recording',
    version: 1,
    id:
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    createdAt: Date.now(),
    versions: options.versions ?? { inspectionProtocol: '1', recordingFormat: '1' },
    origin: { source: options.client.source, target: options.target },
    editor: {
      label: options.label ?? editor.label,
      registeredAt: editor.registeredAt,
      capture: editor.capture
    },
    limits: { maxBytes, maxDispatches: RECORDING_MAX_DISPATCHES, query: queryLimits },
    current: { point: current, queries: currentQueriesCaptured },
    dispatches,
    omissions
  }
  const writer = createRecordingWriter({
    client: options.client,
    target: options.target,
    queryLimits,
    maxBytes,
    envelope,
    omissions,
    dispatches
  })
  writer.captureQueries({
    point: current,
    queries: currentQueries,
    output: currentQueriesCaptured,
    scope: 'current'
  })
  for (const id of ids) writer.captureDispatch(id)
  if (bytes(envelope) > maxBytes)
    throw new Error(
      'Recording metadata exceeds the total byte limit. Select fewer dispatches or increase the limit.'
    )
  return parseProseMirrorRecording(envelope)
}
