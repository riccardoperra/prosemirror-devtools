import { Show, type JSX } from 'solid-js'

import type { TransactionRecord } from '../../../core/types'
import { Badge } from '../../ui/badge'

export interface TransactionBadgesProps {
  record: TransactionRecord
}

export function TransactionBadges(props: TransactionBadgesProps): JSX.Element {
  return (
    <>
      <Show when={props.record.docChanged}>
        <Badge>doc</Badge>
      </Show>
      <Show when={props.record.selectionSet}>
        <Badge>selection</Badge>
      </Show>
      <Show when={(props.record.appendedTransactionCount ?? 0) > 0}>
        <Badge>+{props.record.appendedTransactionCount}</Badge>
      </Show>
      <Show when={props.record.filtered}>
        <Badge tone="danger">filtered</Badge>
      </Show>
      <Show when={props.record.applicationStatus === 'unknown'}>
        <Badge>custom</Badge>
      </Show>
      <Show when={props.record.error}>
        <Badge tone="danger">error</Badge>
      </Show>
    </>
  )
}
