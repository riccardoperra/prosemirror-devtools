import { createMemo, For, type JSX } from 'solid-js'

import type { TransactionRecord } from '../../../../core/types'
import { countLabel } from '../../../formatters'
import { Badge } from '../../../ui/badge'
import { PluginTimelineChart } from './chart'
import { PluginTimelineLaneRail } from './lane-rail'
import { buildPluginTimelineModel } from './model'

import timelineStyles from './timeline.module.css'

const legendItems = [
  ['state', 'State hooks'],
  ['transaction', 'Transaction hooks'],
  ['view', 'View hooks'],
  ['props', 'Other props']
] as const

export interface PluginTimingTimelineProps {
  record: TransactionRecord
}

export function PluginTimingTimeline(props: PluginTimingTimelineProps): JSX.Element {
  const model = createMemo(() => buildPluginTimelineModel(props.record))

  return (
    <section aria-label="Ordered synchronous plugin timeline">
      <div class={timelineStyles.pmPluginTimelineHeading}>
        <span class={timelineStyles.pmPluginTimelineCopy}>
          <strong>Ordered execution timeline</strong>
          <span>Top to bottom: start order · left to right: elapsed dispatch time</span>
        </span>
        <Badge>{countLabel(model().pluginCallCount, 'call')}</Badge>
      </div>
      <div aria-label="Timeline color legend" class={timelineStyles.pmPluginTimelineLegend}>
        <For each={legendItems}>
          {([family, label]) => (
            <span>
              <i data-family={family} />
              {label}
            </span>
          )}
        </For>
        <span>
          <i data-kind="minimum" />
          {'<0.01 ms shown at 2 px'}
        </span>
        <span class={timelineStyles.pmTimelineScrollCue}>Scroll time →</span>
      </div>
      <div class={timelineStyles.pmTimelineShell}>
        <PluginTimelineLaneRail lanes={model().lanes} />
        <div
          aria-label="Scrollable dispatch time axis"
          class={timelineStyles.pmTimelineScroll}
          role="region"
          tabIndex={0}
        >
          <PluginTimelineChart lanes={model().lanes} totalDuration={props.record.totalDuration} />
        </div>
      </div>
    </section>
  )
}
