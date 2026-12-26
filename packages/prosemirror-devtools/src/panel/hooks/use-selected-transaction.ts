import { createMemo, createSignal, type Accessor } from 'solid-js'

import type { TransactionRecord } from '../../core/types'
import { useOptionalPanelInspection } from '../panel-provider'

export interface SelectedTransaction {
  record: Accessor<TransactionRecord | undefined>
  selectedId: Accessor<number>
  select: (id: number) => void
}

export function useSelectedTransaction(
  records: Accessor<readonly TransactionRecord[]>
): SelectedTransaction {
  const inspection = useOptionalPanelInspection()
  if (inspection) {
    return {
      record: inspection.transaction,
      selectedId: () => inspection.transaction()?.id ?? 0,
      select: (id) => {
        const instanceId = inspection.instance()?.id
        if (instanceId) inspection.selectTransaction({ instanceId, id })
      }
    }
  }
  const [requestedId, setRequestedId] = createSignal<number | null>(null)
  const record = createMemo(() => {
    const currentRecords = records()
    const latest = currentRecords.at(-1)
    const requested = requestedId()
    return requested === null
      ? latest
      : (currentRecords.find((item) => item.id === requested) ?? latest)
  })
  const selectedId = createMemo(() => record()?.id ?? 0)
  const select = (id: number): void => {
    setRequestedId(id === records().at(-1)?.id ? null : id)
  }

  return { record, selectedId, select }
}
