import { createMemo, createSignal, untrack, For, Show, type JSX } from 'solid-js'

import type {
  AppliedTransactionRecord,
  DevtoolsMarker,
  TransactionRecord
} from '../../../core/types'
import { formatMs } from '../../formatters'
import { JsonTree } from '../../json-tree'
import { Badge } from '../../ui/badge'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'

import panelStyles from '../../panel.module.css'
import dataStyles from '../../ui/data.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

interface AppliedTransactionProps {
  transaction: AppliedTransactionRecord
}

function AppliedTransaction(props: AppliedTransactionProps): JSX.Element {
  const [open, setOpen] = createSignal(untrack(() => props.transaction.index === 0))

  return (
    <details
      class={dataStyles.pmTransactionRecord}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      open={open()}
    >
      <summary>
        <span class={dataStyles.pmTransactionKind}>
          {props.transaction.appended ? 'Appended' : 'Root'}
        </span>
        <strong>Transaction {props.transaction.index + 1}</strong>
        <span class={surfaceStyles.pmSpacer} />
        <Show when={props.transaction.docChanged}>
          <Badge tone="success">doc</Badge>
        </Show>
        <Show when={props.transaction.selectionSet}>
          <Badge tone="info">selection</Badge>
        </Show>
        <Show when={props.transaction.storedMarksSet}>
          <Badge>marks</Badge>
        </Show>
        <span {...ui.metadata}>
          {props.transaction.steps.length} {props.transaction.steps.length === 1 ? 'step' : 'steps'}
        </span>
      </summary>
      <Show when={open()}>
        <div class={dataStyles.pmTransactionPayload}>
          <section>
            <div {...ui.sectionHeading}>
              <span {...ui.sectionTitle}>Steps</span>
              <Badge>{props.transaction.steps.length}</Badge>
            </div>
            <JsonTree defaultExpandedDepth={4} value={props.transaction.steps} />
          </section>
          <section>
            <div {...ui.sectionHeading}>
              <span {...ui.sectionTitle}>Metadata</span>
              <Badge>{Object.keys(props.transaction.meta).length}</Badge>
            </div>
            <JsonTree defaultExpandedDepth={4} value={props.transaction.meta} />
          </section>
        </div>
      </Show>
    </details>
  )
}

export interface AppliedTransactionsProps {
  record: TransactionRecord
}

export function AppliedTransactions(props: AppliedTransactionsProps): JSX.Element {
  return (
    <Show
      when={props.record.transactions.length > 0}
      fallback={
        <EmptyState>
          {props.record.filtered
            ? 'The root transaction was filtered before it could be applied.'
            : 'No applied transaction payload was observed for this dispatch.'}
        </EmptyState>
      }
    >
      <div class={dataStyles.pmTransactionStack}>
        <For each={props.record.transactions}>
          {(transaction) => <AppliedTransaction transaction={transaction} />}
        </For>
      </div>
    </Show>
  )
}

export interface DispatchDocumentsProps {
  record: TransactionRecord
}

export function DispatchDocuments(props: DispatchDocumentsProps): JSX.Element {
  const [open, setOpen] = createSignal(false)

  return (
    <>
      <section class={dataStyles.pmSelectionDetail}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>Selection</span>
        </div>
        <JsonTree
          defaultExpandedDepth={4}
          value={{
            before: props.record.selectionBefore,
            after: props.record.selectionAfter
          }}
        />
      </section>
      <details
        class={dataStyles.pmDisclosure}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        open={open()}
      >
        <summary>
          <span {...ui.sectionTitle}>Documents</span>
          <span {...ui.metadata}>Before and after JSON</span>
        </summary>
        <Show when={open()}>
          <div class={rowStyles.pmDetailColumns}>
            <section>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>Before</span>
              </div>
              <JsonTree defaultExpandedDepth={2} value={props.record.docBefore} />
            </section>
            <section>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>After</span>
              </div>
              <JsonTree defaultExpandedDepth={2} value={props.record.docAfter} />
            </section>
          </div>
        </Show>
      </details>
    </>
  )
}

export interface DispatchMarkersProps {
  markers: readonly DevtoolsMarker[]
}

export function DispatchMarkers(props: DispatchMarkersProps): JSX.Element {
  const orderedMarkers = createMemo(() =>
    [...props.markers].sort((left, right) => left.startOffset - right.startOffset)
  )

  return (
    <Show when={orderedMarkers().length > 0}>
      <section aria-label="Custom markers" {...ui.group}>
        <div class={panelStyles.pmWorkspaceHeading}>
          <span {...ui.sectionTitle}>Markers</span>
          <Badge>{orderedMarkers().length}</Badge>
        </div>
        <For each={orderedMarkers()}>
          {(marker) => (
            <div class={dataStyles.pmMarkerEntry} data-tone={marker.tone}>
              <div class={dataStyles.pmMarkerRow}>
                <i aria-hidden="true" class={dataStyles.pmStatusDot} />
                <span class={rowStyles.pmRowMain}>
                  <span {...ui.rowTitle}>{marker.label}</span>
                  <span {...ui.metadata}>
                    {marker.category ?? 'custom'} · at {formatMs(marker.startOffset)}
                  </span>
                </span>
                <span class={dataStyles.pmMarkerTime}>
                  {marker.duration === null ? 'point' : formatMs(marker.duration)}
                </span>
              </div>
              <Show when={marker.data !== undefined}>
                <JsonTree defaultExpandedDepth={4} value={marker.data} />
              </Show>
            </div>
          )}
        </For>
      </section>
    </Show>
  )
}
