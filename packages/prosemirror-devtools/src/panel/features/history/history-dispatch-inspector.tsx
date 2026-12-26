import { Node as ProseMirrorNode } from 'prosemirror-model'
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import { restoreDocument } from '../../../core/snapshots'
import { getRecordedTransactionDocument } from '../../../core/store/transaction-record'
import type { RegisteredProseMirrorInstance, TransactionRecord } from '../../../core/types'
import { formatDateTime, formatMs, formatTime } from '../../formatters'
import { JsonTree } from '../../json-tree'
import { useOptionalPanelInspection } from '../../panel-provider'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { inlineAction, action } from '../../ui/controls'
import { Field, fields } from '../../ui/field'
import * as ui from '../../ui/layout'
import { ViewSwitch } from '../../ui/view-switch'
import { ChangesView } from '../changes/changes-view'
import { DocumentDiffView } from '../changes/document-diff-view'
import { DispatchMarkers } from '../dispatch/dispatch-details'
import { DispatchEffects } from '../dispatch/dispatch-effects'
import { TransactionBadges } from '../dispatch/transaction-badges'
import { DispatchHeadlineText, StepLine } from './step-line'
import {
  describeSelection,
  summarizeDispatch,
  summarizeTransactions,
  transactionOrigin,
  type TransactionSummary
} from './summarize-dispatch'

import panelStyles from '../../panel.module.css'
import dataStyles from '../../ui/data.module.css'
import fieldStyles from '../../ui/field.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'
import historyStyles from './history.module.css'

export interface HistoryDispatchInspectorProps {
  instance: RegisteredProseMirrorInstance
  record: TransactionRecord
}

function MetaValue(props: { value: unknown }): JSX.Element {
  return (
    <Show
      when={props.value !== null && typeof props.value === 'object'}
      fallback={
        <span class={fieldStyles.pmStepSubject}>
          {JSON.stringify(props.value) ?? String(props.value)}
        </span>
      }
    >
      <JsonTree defaultExpandedDepth={0} value={props.value} />
    </Show>
  )
}

function JsonDisclosure(props: { label: string; children: () => JSX.Element }): JSX.Element {
  const [open, setOpen] = createSignal(false)
  return (
    <details
      class={dataStyles.pmDisclosure}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{props.label}</summary>
      <Show when={open()}>{props.children()}</Show>
    </details>
  )
}

function TransactionSection(props: {
  record: TransactionRecord
  summary: TransactionSummary
  onPlugin?: ((key: string) => void) | undefined
}): JSX.Element {
  const transaction = () => props.summary.transaction
  const origin = createMemo(() => transactionOrigin(props.record, transaction()))
  const meta = createMemo(() => Object.entries(transaction().meta))

  return (
    <section aria-label={origin().label} {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>{origin().label}</span>
        <Show when={origin().pluginKey && props.onPlugin}>
          <button
            {...inlineAction}
            onClick={() => {
              const key = origin().pluginKey
              if (key) props.onPlugin?.(key)
            }}
            type="button"
          >
            Inspect plugin
          </button>
        </Show>
        <span class={surfaceStyles.pmSpacer} />
        <Show when={transaction().docChanged}>
          <Badge tone="success">doc</Badge>
        </Show>
        <Show when={transaction().selectionSet}>
          <Badge tone="info">selection</Badge>
        </Show>
        <Show when={transaction().storedMarksSet}>
          <Badge>marks</Badge>
        </Show>
      </div>
      <dl {...fields}>
        <Field label="steps">
          <Show
            when={props.summary.steps.length > 0}
            fallback={<span class={rowStyles.pmMuted}>none</span>}
          >
            <ol class={fieldStyles.pmStepList}>
              <For each={props.summary.steps}>
                {(step, index) => (
                  <li>
                    <span class={fieldStyles.pmStepIndex}>{index() + 1}</span>
                    <StepLine step={step} />
                    <span class={fieldStyles.pmStepType}>{step.stepType}</span>
                  </li>
                )}
              </For>
            </ol>
          </Show>
        </Field>
        <For each={meta()}>
          {([key, value]) => (
            <Field label={key}>
              <MetaValue value={value} />
            </Field>
          )}
        </For>
        <Show when={transaction().captureError}>
          {(error) => (
            <Field label="capture">
              <span class={rowStyles.pmMuted}>{error()}</span>
            </Field>
          )}
        </Show>
      </dl>
      <Show when={transaction().steps.length > 0}>
        <JsonDisclosure label="Steps JSON">
          {() => <JsonTree defaultExpandedDepth={3} value={transaction().steps} />}
        </JsonDisclosure>
      </Show>
    </section>
  )
}

function dispatchDocuments(record: TransactionRecord, schema: ProseMirrorNode['type']['schema']) {
  const read = (phase: 'before' | 'after'): ProseMirrorNode | null => {
    const kept = getRecordedTransactionDocument(record, phase)
    if (kept) return kept
    try {
      return ProseMirrorNode.fromJSON(
        schema,
        (phase === 'before' ? record.docBefore : record.docAfter) as never
      )
    } catch {
      return null
    }
  }
  const before = read('before')
  const after = read('after')
  return before && after ? { before, after } : undefined
}

export function HistoryDispatchInspector(props: HistoryDispatchInspectorProps): JSX.Element {
  const [mode, setMode] = createSignal<'summary' | 'changes'>('summary')
  const inspection = useOptionalPanelInspection()
  const transactions = createMemo(() => summarizeTransactions(props.record))
  const headline = createMemo(() => summarizeDispatch(props.record, transactions()))
  const selectionBefore = createMemo(() => describeSelection(props.record.selectionBefore))
  const selectionAfter = createMemo(() => describeSelection(props.record.selectionAfter))
  const documents = createMemo(() =>
    dispatchDocuments(props.record, props.instance.view.state.schema)
  )
  const appended = () => props.record.transactions.filter(({ appended }) => appended).length
  const open = (panel: string): void => {
    inspection?.selectTransaction({
      instanceId: props.record.instanceId,
      id: props.record.id,
      panel
    })
  }

  return (
    <section
      aria-label={`Dispatch ${props.record.id} inspector`}
      class={cx(surfaceStyles.pmDispatchInspector, surfaceStyles.pmScroll)}
    >
      <header class={historyStyles.pmDispatchHeader}>
        <div class={historyStyles.pmDispatchIdentity}>
          <strong>#{props.record.id}</strong>
          <span class={historyStyles.pmDispatchTitle} title={headline().title}>
            <DispatchHeadlineText headline={headline()} />
          </span>
          <span class={historyStyles.pmDispatchTimestamp}>
            <time
              class={historyStyles.pmHistoryTimestamp}
              dateTime={new Date(props.record.timestamp).toISOString()}
              title={formatDateTime(props.record.timestamp)}
            >
              {formatTime(props.record.timestamp)}
            </time>{' '}
            · {formatMs(props.record.totalDuration)}
          </span>
        </div>
        <span class={surfaceStyles.pmSpacer} />
        <Show when={inspection}>
          <button {...inlineAction} onClick={() => open('state')} type="button">
            Document
          </button>
          <button {...inlineAction} onClick={() => open('performance')} type="button">
            Performance
          </button>
        </Show>
        <button
          {...action}
          onClick={() =>
            restoreDocument(props.instance.view, props.record.docAfter, props.record.selectionAfter)
          }
          title="Put the editor back to the document and selection after this dispatch"
          type="button"
        >
          Restore
        </button>
      </header>
      <DispatchEffects record={props.record} showRaw />
      <div {...ui.toolbar}>
        <ViewSwitch
          label="Transaction inspection mode"
          onChange={setMode}
          options={[
            { value: 'summary', label: 'Summary' },
            { value: 'changes', label: 'Changes & mapping' }
          ]}
          value={mode()}
        />
      </div>
      <Show when={mode() === 'summary'} fallback={<ChangesView record={props.record} />}>
        <aside aria-label="Transaction details" {...ui.sections}>
          <Show when={props.record.error}>{(error) => <div {...ui.warning}>{error()}</div>}</Show>
          <section aria-label="Dispatch result" {...ui.group}>
            <dl {...fields}>
              <Field label="result">
                <TransactionBadges record={props.record} />
                <Show when={!props.record.docChanged && !props.record.selectionSet}>
                  <span class={rowStyles.pmMuted}>no document or selection change</span>
                </Show>
              </Field>
              <Field label="selection">
                <Show
                  when={selectionBefore() !== selectionAfter()}
                  fallback={
                    <>
                      <span>{selectionAfter()}</span>
                      <span class={rowStyles.pmMuted}>unchanged</span>
                    </>
                  }
                >
                  <span class={rowStyles.pmMuted}>{selectionBefore()}</span>
                  <span aria-hidden="true" class={fieldStyles.pmPathSeparator}>
                    →
                  </span>
                  <span>{selectionAfter()}</span>
                </Show>
              </Field>
              <Field label="transactions">
                <span>
                  {props.record.transactions.length}
                  <Show when={appended() > 0}>
                    <span class={rowStyles.pmMuted}>
                      {' '}
                      · 1 root, {appended()} appended by plugins
                    </span>
                  </Show>
                </span>
              </Field>
            </dl>
          </section>
          <Show when={props.record.docChanged ? documents() : undefined}>
            {(docs) => <DocumentDiffView after={docs().after} before={docs().before} />}
          </Show>
          <Show
            when={props.record.transactions.length > 0}
            fallback={
              <p class={panelStyles.pmSectionNote}>
                {props.record.filtered
                  ? 'The root transaction was filtered before it could be applied.'
                  : 'No applied transaction payload was observed for this dispatch.'}
              </p>
            }
          >
            <For each={transactions()}>
              {(summary) => (
                <TransactionSection
                  onPlugin={inspection ? (key) => inspection.selectPlugin(key) : undefined}
                  record={props.record}
                  summary={summary}
                />
              )}
            </For>
          </Show>
          <DispatchMarkers markers={props.record.markers} />
        </aside>
      </Show>
    </section>
  )
}
