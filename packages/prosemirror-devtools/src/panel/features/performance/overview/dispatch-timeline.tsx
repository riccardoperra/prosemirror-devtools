import { iconButtonStyleProps } from '@codeui/styles/iconbutton'
import { Chart } from '@tanstack/solid-charts'
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import { formatMs } from '../../../formatters'
import { cx } from '../../../styles'
import { phaseColors } from './timeline-bars'
import { buildTimelineModel, type DispatchTimelineProps } from './timeline-model'
import { chartHeight, chartMargin, dispatchWindowSize } from './timeline-scale'

import surfaceStyles from '../../../ui/surfaces.module.css'
import costStyles from '../dispatch-cost/cost.module.css'
import chartStyles from './chart.module.css'

const stepAction = iconButtonStyleProps({
  variant: 'secondary',
  size: 'xs',
  class: cx(chartStyles.pmStepButton)
})

const legend = [
  ['Initialization', phaseColors['Initialization']],
  ['State apply', phaseColors['State apply']],
  ['View update', phaseColors['View update']],
  ['Custom code', phaseColors['Custom code']],
  ['Other sync work', phaseColors['Other sync work']]
] as const

export function DispatchTimeline(props: DispatchTimelineProps): JSX.Element {
  const [windowStartId, setWindowStartId] = createSignal<number | null>(null)
  const model = createMemo(() => buildTimelineModel(props, windowStartId()))

  const selectAtIndex = (index: number): void => {
    const target = props.records[index]
    if (!target) return

    const current = model().window
    let nextStartIndex = current.startIndex
    if (index < current.startIndex) {
      nextStartIndex = index
    } else if (index >= current.endIndex) {
      nextStartIndex = Math.max(0, index - dispatchWindowSize + 1)
    }

    setWindowStartId(
      index === props.records.length - 1 ? null : (props.records[nextStartIndex]?.id ?? null)
    )
    props.onSelect(target.id)
  }

  return (
    <section class={chartStyles.pmChartWrap}>
      <TimelineToolbar
        model={model()}
        count={props.dispatchCount}
        retained={props.records.length}
        select={selectAtIndex}
      />
      <div
        class={cx(chartStyles.pmTanstackChart, chartStyles.pmDispatchChart)}
        data-detail-threshold-mode={model().fixedDetailThresholdMs === null ? 'auto' : 'fixed'}
        data-detail-threshold-ms={model().scale.detailThresholdMs}
        data-frame-budget-ms={model().scale.frameBudgetMs}
        data-has-initialization={props.initialization !== null}
        data-scale-maximum-ms={model().scale.maximum}
        data-selected-id={props.selectedId}
        data-slot-count={model().slotCount}
        data-window-end-id={model().window.visible.at(-1)?.id}
        data-window-start-id={model().window.visible.at(0)?.id}
      >
        <Show when={model().scale.detailThresholdMs > 0}>
          <span
            aria-hidden="true"
            class={chartStyles.pmDurationDetailZone}
            style={{
              'inset-block-end': 2 + chartMargin.bottom + 'px',
              'inset-block-start': 4 + model().scale.detailZoneTop + 'px',
              'inset-inline-end': 8 + chartMargin.right + 'px',
              'inset-inline-start': 8 + chartMargin.left + 'px'
            }}
          />
        </Show>
        <span
          aria-hidden="true"
          class={chartStyles.pmFrameBudgetReference}
          style={{
            'inset-block-start': 4 + model().scale.budgetLineTop + 'px',
            'inset-inline-end': 8 + chartMargin.right + 'px',
            'inset-inline-start': 8 + chartMargin.left + 'px'
          }}
        >
          <span class={chartStyles.pmFrameBudgetLabel}>
            {model().budgetTime}
            <span>{model().budgetRate}</span>
          </span>
        </span>
        <div class={chartStyles.pmDispatchChartPlot}>
          <Chart
            ariaDescription={
              (props.initialization
                ? 'The first yellow bar summarizes measured state initialization and view creation plugin hooks. '
                : '') +
              'Stacked state apply, view update, custom code, and other synchronous duration for recent dispatches. A minimal muted bar means the dispatch completed below the browser timer resolution. The dashed line marks the ' +
              model().budgetTime +
              model().budgetRate +
              '. ' +
              model().scaleDescription +
              ' This is a dispatch-time budget, not measured browser frame rate.'
            }
            ariaLabel="Dispatch duration bar chart"
            definition={model().definition}
            height={chartHeight}
            initialWidth={model().initialWidth}
            onSelect={(point) => {
              if (!point || point.datum.kind !== 'dispatch' || point.datum.dispatchId === null) {
                return
              }
              selectAtIndex(
                props.records.findIndex((record) => record.id === point.datum.dispatchId)
              )
            }}
          />
        </div>
      </div>
    </section>
  )
}

function TimelineToolbar(props: {
  model: ReturnType<typeof buildTimelineModel>
  count: number
  retained: number
  select: (index: number) => void
}): JSX.Element {
  return (
    <div
      aria-label="Performance overview and dispatch navigation"
      class={cx(chartStyles.pmChartHeader, chartStyles.pmPerformanceToolbar)}
    >
      <div aria-label="Performance summary" class={chartStyles.pmChartSummary} role="list">
        <span class={chartStyles.pmChartSummaryMetric} role="listitem">
          <span>Dispatches</span>
          <strong>{props.count}</strong>
          <Show when={props.retained < props.count}>
            <small>{props.retained} retained</small>
          </Show>
        </span>
        <span class={chartStyles.pmChartSummaryMetric} role="listitem">
          <span>Average</span>
          <strong>{formatMs(props.model.summary.average)}</strong>
        </span>
        <span class={chartStyles.pmChartSummaryMetric} role="listitem">
          <span>p95</span>
          <strong>{formatMs(props.model.summary.percentile95)}</strong>
        </span>
        <span class={chartStyles.pmChartSummaryMetric} role="listitem">
          <span>Maximum</span>
          <strong>{formatMs(props.model.summary.maximum)}</strong>
        </span>
      </div>
      <div aria-label="Dispatch selection" class={chartStyles.pmDispatchSelection} role="group">
        <button
          aria-label="Select previous dispatch"
          {...stepAction}
          disabled={!props.model.hasPrevious}
          onClick={() => props.select(props.model.window.selectedIndex - 1)}
          title="Previous dispatch"
          type="button"
        >
          <span aria-hidden="true">←</span>
        </button>
        <output
          aria-label={
            'Selected dispatch ' +
            Math.max(0, props.model.window.selectedIndex + 1) +
            ' of ' +
            props.retained
          }
          aria-live="polite"
        >
          {props.model.selectionLabel}
        </output>
        <button
          aria-label="Select next dispatch"
          {...stepAction}
          disabled={!props.model.hasNext}
          onClick={() => props.select(props.model.window.selectedIndex + 1)}
          title="Next dispatch"
          type="button"
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <span class={surfaceStyles.pmSpacer} />
      <div aria-label="Dispatch phases" class={chartStyles.pmChartLegend}>
        <For each={legend}>
          {([label, color]) => (
            <span>
              <i class={costStyles.pmLegendDot} style={{ background: color }} />
              {label.toLowerCase()}
            </span>
          )}
        </For>
      </div>
    </div>
  )
}
