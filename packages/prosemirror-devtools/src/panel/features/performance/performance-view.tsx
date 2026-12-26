import { createMemo, Show, type JSX } from 'solid-js'

import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { createIdleValue } from '../../hooks/create-idle-value'
import { useSelectedTransaction } from '../../hooks/use-selected-transaction'
import { cx } from '../../styles'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'
import { PluginPerformanceTable } from './cumulative/plugin-performance-table'
import { DispatchTimeline } from './overview/dispatch-timeline'
import { buildInitializationTimelineEntry } from './overview/timeline-bars'
import { PerformanceDispatchInspector } from './performance-dispatch-inspector'

import surfaceStyles from '../../ui/surfaces.module.css'

export interface PerformanceViewProps {
  instance: RegisteredProseMirrorInstance
  detailThresholdMs: number | undefined
  frameBudgetMs: number
}

export function PerformanceView(props: PerformanceViewProps): JSX.Element {
  const records = createMemo(() => props.instance.transactions)
  const selection = useSelectedTransaction(records)
  const view = createIdleValue(() => ({
    instance: props.instance,
    records: records(),
    selected: selection.record(),
    selectedId: selection.selectedId()
  }))
  const initialization = createMemo(() => buildInitializationTimelineEntry(view().instance))
  const hasPerformanceData = createMemo(
    () => view().records.length > 0 || initialization() !== null
  )

  return (
    <Show
      when={hasPerformanceData()}
      fallback={<EmptyState>Dispatch a transaction to render performance bars.</EmptyState>}
    >
      <div class={cx(surfaceStyles.pmScroll, surfaceStyles.pmPerformanceView)}>
        <div {...ui.chart}>
          <DispatchTimeline
            detailThresholdMs={props.detailThresholdMs}
            dispatchCount={view().instance.dispatchCount}
            frameBudgetMs={props.frameBudgetMs}
            initialization={initialization()}
            onSelect={selection.select}
            records={view().records}
            selectedId={view().selectedId}
          />
        </div>
        <Show when={view().selected}>
          {(record) => (
            <div {...ui.splitGroup}>
              <PerformanceDispatchInspector instance={view().instance} record={record()} />
            </div>
          )}
        </Show>
        <div {...ui.splitGroup}>
          <PluginPerformanceTable summaries={view().instance.pluginTimings} />
          <div {...ui.note}>
            <strong>Full sync</strong> merges the time covered by one plugin&apos;s observed hooks
            in the selected dispatch, so its nested spans count once. Hook chips and plugin rows are
            inclusive and may overlap; do not add them together. Plugin <code>view.update</code>{' '}
            runs inside <code>EditorView.updateState</code> and is included. Synchronous layout
            forced during these calls is included; later paint, compositing, and asynchronous
            framework commits are not.
          </div>
        </div>
      </div>
    </Show>
  )
}
