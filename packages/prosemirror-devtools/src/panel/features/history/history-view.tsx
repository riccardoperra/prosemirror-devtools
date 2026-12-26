import { createMemo, Show, type JSX } from 'solid-js'

import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { useSelectedTransaction } from '../../hooks/use-selected-transaction'
import { EmptyState } from '../../ui/empty-state'
import { ResizableSplit } from '../../ui/resizable-split'
import { HistoryDispatchInspector } from './history-dispatch-inspector'
import { TransactionList } from './transaction-list'

import historyStyles from './history.module.css'

export interface HistoryViewProps {
  instance: RegisteredProseMirrorInstance
  onClear: () => void
}

export function HistoryView(props: HistoryViewProps): JSX.Element {
  const records = createMemo(() => props.instance.transactions)
  const { record: selected, selectedId, select } = useSelectedTransaction(records)

  return (
    <Show
      when={selected()}
      fallback={<EmptyState>Dispatch a transaction to begin recording history.</EmptyState>}
    >
      {(record) => (
        <ResizableSplit label="Dispatch list width" class={historyStyles.pmHistoryLayout}>
          <TransactionList
            onClear={props.onClear}
            onSelect={select}
            records={records()}
            selectedId={selectedId()}
          />
          <HistoryDispatchInspector instance={props.instance} record={record()} />
        </ResizableSplit>
      )}
    </Show>
  )
}
