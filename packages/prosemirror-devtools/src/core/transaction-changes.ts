import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { Transaction } from 'prosemirror-state'
import { Mapping, StepMap } from 'prosemirror-transform'

import type { SerializedValue, TransactionRecord } from './types'

export interface StepChangeRange {
  readonly oldStart: number
  readonly oldEnd: number
  readonly newStart: number
  readonly newEnd: number
}

export interface StepDocumentChange {
  readonly kind: 'content' | 'document'
  readonly from: number
  readonly oldTo: number
  readonly newTo: number
  /** Content changes are slices; root markup changes include the complete document. */
  readonly before: SerializedValue
  readonly after: SerializedValue
}

export interface RecordedStepDetails {
  readonly index: number
  readonly ranges: readonly StepChangeRange[]
  readonly documentSizeBefore: number
  readonly documentSizeAfter: number
  /** Map index in the same applied transaction, if it mirrors this step. */
  readonly mirror: number | null
  /** Computed on first inspection, including mark/attribute changes with an empty StepMap. */
  readonly change: StepDocumentChange | null
}

function documentChange(
  before: ProseMirrorNode,
  after: ProseMirrorNode
): StepDocumentChange | null {
  if (!before.sameMarkup(after)) {
    return {
      kind: 'document',
      from: 0,
      oldTo: before.content.size,
      newTo: after.content.size,
      before: before.toJSON() as SerializedValue,
      after: after.toJSON() as SerializedValue
    }
  }
  const from = before.content.findDiffStart(after.content)
  if (from === null) return null
  const end = before.content.findDiffEnd(after.content)
  if (end === null) return null
  const overlapOfRepeatedContent = Math.max(0, from - Math.min(end.a, end.b))
  const oldTo = end.a + overlapOfRepeatedContent
  const newTo = end.b + overlapOfRepeatedContent
  return {
    kind: 'content',
    from,
    oldTo,
    newTo,
    before: before.slice(from, oldTo).toJSON() as SerializedValue,
    after: after.slice(from, newTo).toJSON() as SerializedValue
  }
}

function lazyDocumentChange(
  before: ProseMirrorNode,
  after: ProseMirrorNode
): () => StepDocumentChange | null {
  let pending: { before: ProseMirrorNode; after: ProseMirrorNode } | null = { before, after }
  let change: StepDocumentChange | null = null
  return () => {
    if (pending) {
      change = documentChange(pending.before, pending.after)
      pending = null
    }
    return change
  }
}

export function captureStepDetails(transaction: Transaction): readonly RecordedStepDetails[] {
  return transaction.docs.map((before, index) => {
    const ranges: StepChangeRange[] = []
    transaction.mapping.maps[index]?.forEach((oldStart, oldEnd, newStart, newEnd) => {
      ranges.push({ oldStart, oldEnd, newStart, newEnd })
    })
    const after = transaction.docs[index + 1] ?? transaction.doc
    const readChange = lazyDocumentChange(before, after)
    return {
      index,
      ranges,
      documentSizeBefore: before.content.size,
      documentSizeAfter: after.content.size,
      mirror: transaction.mapping.getMirror(index) ?? null,
      get change() {
        return readChange()
      }
    }
  })
}

export interface PositionMappingResult {
  readonly pos: number
  readonly deleted: boolean
  readonly deletedBefore: boolean
  readonly deletedAfter: boolean
  readonly deletedAcross: boolean
}

export interface PositionMappingTrace {
  readonly transactionIndex: number
  readonly stepIndex: number
  readonly before: number
  readonly result: PositionMappingResult
}

function resultSnapshot(result: PositionMappingResult): PositionMappingResult {
  return {
    pos: result.pos,
    deleted: result.deleted,
    deletedBefore: result.deletedBefore,
    deletedAfter: result.deletedAfter,
    deletedAcross: result.deletedAcross
  }
}

function stepMapOf(step: RecordedStepDetails): StepMap {
  return new StepMap(
    step.ranges.flatMap((range) => [
      range.oldStart,
      range.oldEnd - range.oldStart,
      range.newEnd - range.newStart
    ])
  )
}

function accumulateMappingResult(
  current: PositionMappingResult,
  next: PositionMappingResult
): PositionMappingResult {
  return {
    pos: next.pos,
    deleted: current.deleted || next.deleted,
    deletedBefore: current.deletedBefore || next.deletedBefore,
    deletedAfter: current.deletedAfter || next.deletedAfter,
    deletedAcross: current.deletedAcross || next.deletedAcross
  }
}

function canMapRecordedPosition(record: TransactionRecord, position: number): boolean {
  if (record.applicationStatus !== 'applied' || !Number.isSafeInteger(position) || position < 0)
    return false
  const transactions = record.transactions
  if (transactions.some((transaction) => transaction.stepDetails === undefined)) return false
  const firstStep = transactions.find((transaction) => transaction.stepDetails?.length)
    ?.stepDetails?.[0]
  return !firstStep || position <= firstStep.documentSizeBefore
}

/** Maps only known applied steps; never pretends an unobserved custom dispatch was applied. */
export function mapRecordedPosition(
  record: TransactionRecord,
  position: number,
  assoc: -1 | 1 = 1
): {
  result: PositionMappingResult
  trace: readonly PositionMappingTrace[]
} | null {
  if (!canMapRecordedPosition(record, position)) return null
  const mapping = new Mapping()
  const trace: PositionMappingTrace[] = []
  let current = resultSnapshot(StepMap.empty.mapResult(position, assoc))
  for (const transaction of record.transactions) {
    const offset = mapping.maps.length
    for (const step of transaction.stepDetails ?? []) {
      const before = current.pos
      const map = stepMapOf(step)
      const mirror =
        step.mirror !== null && step.mirror < step.index ? offset + step.mirror : undefined
      mapping.appendMap(map, mirror)
      const completesMirrorPairNeedingFullPrefix = mirror !== undefined
      current = completesMirrorPairNeedingFullPrefix
        ? resultSnapshot(mapping.mapResult(position, assoc))
        : accumulateMappingResult(current, map.mapResult(before, assoc))
      trace.push({
        transactionIndex: transaction.index,
        stepIndex: step.index,
        before,
        result: current
      })
    }
  }
  return { result: current, trace }
}
