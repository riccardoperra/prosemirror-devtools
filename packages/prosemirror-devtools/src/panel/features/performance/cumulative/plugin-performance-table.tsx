import { createMemo, For, Show, type JSX } from 'solid-js'

import type { PluginTimingSummary } from '../../../../core/types'
import { formatMs } from '../../../formatters'
import { cx } from '../../../styles'
import { dataTable } from '../../../ui/controls'
import * as ui from '../../../ui/layout'
import { hookLabel } from '../plugin-timing-formatters'

import rowStyles from '../../../ui/rows.module.css'
import surfaceStyles from '../../../ui/surfaces.module.css'
import costStyles from '../dispatch-cost/cost.module.css'
import chartStyles from '../overview/chart.module.css'

export interface PluginPerformanceTableProps {
  summaries: readonly PluginTimingSummary[]
}

export function PluginPerformanceTable(props: PluginPerformanceTableProps): JSX.Element {
  const maximum = createMemo(() => Math.max(...props.summaries.map((item) => item.total), 0.001))

  return (
    <details class={cx(chartStyles.pmChartWrap, costStyles.pmCumulativeHooks)}>
      <summary class={chartStyles.pmChartHeader}>
        <span {...ui.sectionTitle}>Cumulative hook time</span>
        <span class={surfaceStyles.pmSpacer} />
        <span {...ui.metadata}>{props.summaries.length} hooks · since clear</span>
      </summary>
      <table {...dataTable}>
        <thead>
          <tr>
            <th>Plugin / hook</th>
            <th>Calls</th>
            <th>Average</th>
            <th>Max</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          <Show
            when={props.summaries.length > 0}
            fallback={
              <tr>
                <td class={rowStyles.pmMuted} colSpan={5}>
                  Wrap plugins with instrumentProseMirrorPlugins to attribute their work.
                </td>
              </tr>
            }
          >
            <For each={props.summaries.slice(0, 25)}>
              {(item) => (
                <tr>
                  <td>
                    <span {...ui.rowTitle}>{item.pluginLabel}</span>
                    <div class={cx(surfaceStyles.pmRowDetail, rowStyles.pmMono)}>
                      {hookLabel(item.hook)}
                    </div>
                    <div class={rowStyles.pmMeter}>
                      <span style={{ width: `${(item.total / maximum()) * 100}%` }} />
                    </div>
                  </td>
                  <td class={rowStyles.pmMono}>{item.count}</td>
                  <td class={rowStyles.pmMono}>{formatMs(item.average)}</td>
                  <td class={rowStyles.pmMono}>{formatMs(item.max)}</td>
                  <td class={rowStyles.pmMono}>{formatMs(item.total)}</td>
                </tr>
              )}
            </For>
          </Show>
        </tbody>
      </table>
    </details>
  )
}
