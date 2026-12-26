import { For, Show, type JSX } from 'solid-js'

import dataStyles from './data.module.css'
import rowStyles from './rows.module.css'

export interface CompactMetric {
  label: string
  value: string
  detail?: string
}

export interface CompactMetricsProps {
  label: string
  metrics: readonly CompactMetric[]
}

export function CompactMetrics(props: CompactMetricsProps): JSX.Element {
  return (
    <section aria-label={props.label} class={rowStyles.pmCompactMetrics}>
      <For each={props.metrics}>
        {(metric) => (
          <div class={rowStyles.pmCompactMetric}>
            <i aria-hidden="true" class={dataStyles.pmStatusDot} />
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <Show when={metric.detail}>
              {(detail) => <small title={detail()}>{detail()}</small>}
            </Show>
          </div>
        )}
      </For>
    </section>
  )
}
