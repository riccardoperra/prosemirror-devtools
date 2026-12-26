import { createMemo, For, Show, type JSX } from 'solid-js'

import type { PluginTimingGroup } from '../../../../performance/group-plugin-timings'
import { countLabel, formatMs } from '../../../formatters'
import { Badge } from '../../../ui/badge'
import * as ui from '../../../ui/layout'
import { hookFamily, hookLabel, hookTitle } from '../plugin-timing-formatters'

import rowStyles from '../../../ui/rows.module.css'
import costStyles from './cost.module.css'

export interface PluginTimingDetailsProps {
  groups: readonly PluginTimingGroup[]
  dispatchDuration: number
}

export function PluginTimingDetails(props: PluginTimingDetailsProps): JSX.Element {
  const safeDispatchDuration = createMemo(() => Math.max(props.dispatchDuration, 0.001))

  return (
    <details class={costStyles.pmPluginBreakdownDetails}>
      <summary>
        <span {...ui.sectionTitle}>Exact hook breakdown</span>
        <Badge>
          {countLabel(
            props.groups.reduce((count, group) => count + group.callCount, 0),
            'call'
          )}
        </Badge>
      </summary>
      <div aria-hidden="true" class={costStyles.pmPluginTimingColumns}>
        <span>Plugin</span>
        <span>Hook time</span>
        <span>Full sync</span>
      </div>
      <div
        aria-label="Plugins ordered by synchronous cost"
        class={costStyles.pmPluginTimingList}
        role="list"
      >
        <For each={props.groups}>
          {(group, index) => (
            <div
              class={costStyles.pmPluginTimingGroup}
              data-plugin-key={group.pluginKey}
              role="listitem"
            >
              <div class={costStyles.pmPluginTimingIdentity} title={group.pluginKey}>
                <span class={costStyles.pmPluginTimingRank}>{index() + 1}</span>
                <span class={costStyles.pmPluginIdentityCopy}>
                  <span {...ui.rowTitle}>{group.pluginLabel}</span>
                  <span {...ui.metadata}>
                    {group.hooks.length} {group.hooks.length === 1 ? 'hook' : 'hooks'} ·{' '}
                    {group.callCount} {group.callCount === 1 ? 'call' : 'calls'}
                  </span>
                </span>
              </div>
              <div class={costStyles.pmPluginHookList}>
                <For each={group.hooks}>
                  {(hook) => (
                    <span
                      aria-label={`${hookLabel(hook.hook)}, ${formatMs(hook.duration)}, ${hook.callCount} ${hook.callCount === 1 ? 'call' : 'calls'}, maximum call ${formatMs(hook.maxDuration)}`}
                      class={costStyles.pmPluginHookChip}
                      data-family={hookFamily(hook.hook)}
                      title={hookTitle(hook.hook, hook.callCount, hook.maxDuration)}
                    >
                      <span class={costStyles.pmPluginHookName}>{hookLabel(hook.hook)}</span>
                      <span class={rowStyles.pmMono}>{formatMs(hook.duration)}</span>
                      <Show when={hook.callCount > 1}>
                        <span class={costStyles.pmPluginHookCount}>×{hook.callCount}</span>
                      </Show>
                    </span>
                  )}
                </For>
              </div>
              <div class={costStyles.pmPluginFullTime}>
                <span class={costStyles.pmPluginFullValue}>{formatMs(group.duration)}</span>
                <span class={costStyles.pmPluginFullLabel}>full sync</span>
                <span class={costStyles.pmPluginFullMeter} aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, (group.duration / safeDispatchDuration()) * 100)}%`
                    }}
                  />
                </span>
              </div>
            </div>
          )}
        </For>
      </div>
    </details>
  )
}
