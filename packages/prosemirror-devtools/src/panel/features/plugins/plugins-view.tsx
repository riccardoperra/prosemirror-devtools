import { createMemo, For, Show, type JSX } from 'solid-js'

import { inspectPlugins } from '../../../core/serialize'
import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { JsonTree } from '../../json-tree'
import { readInstanceState } from '../../store/instance-state'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { searchField } from '../../ui/controls'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'
import { usePluginSelection } from './use-plugin-selection'

import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

export interface PluginsViewProps {
  instance: RegisteredProseMirrorInstance
}

export function PluginsView(props: PluginsViewProps): JSX.Element {
  const plugins = createMemo(() => inspectPlugins(readInstanceState(props.instance)))
  const { query, setQuery, filtered, selected, select } = usePluginSelection(plugins)

  return (
    <ResizableSplit label="Plugin list width">
      <div {...ui.pane}>
        <div {...ui.panelHeading}>
          <input
            aria-label="Search plugins"
            {...searchField}
            onInput={(event) => setQuery(event.currentTarget.value)}
            placeholder="Filter plugins…"
            value={query()}
          />
        </div>
        <ul class={rowStyles.pmList}>
          <For each={filtered()}>
            {(plugin) => (
              <li>
                <button
                  aria-pressed={selected()?.key === plugin.key}
                  class={rowStyles.pmListRow}
                  onClick={() => select(plugin.key)}
                  type="button"
                >
                  <span class={rowStyles.pmRowMain}>
                    <span class={cx(surfaceStyles.pmRowTitle, rowStyles.pmMono)}>{plugin.key}</span>
                    <span {...ui.metadata}>
                      {plugin.props.length} props · index {plugin.index}
                    </span>
                  </span>
                  <Badge tone={plugin.hasState ? 'success' : undefined}>
                    {plugin.hasState ? 'state' : 'stateless'}
                  </Badge>
                </button>
              </li>
            )}
          </For>
        </ul>
      </div>
      <div {...ui.pane}>
        <Show when={selected()} fallback={<EmptyState>No matching plugins.</EmptyState>}>
          {(plugin) => (
            <>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>{plugin().key}</span>
                <span class={surfaceStyles.pmSpacer} />
                <Badge>{plugin().props.join(', ') || 'no props'}</Badge>
              </div>
              <JsonTree value={plugin().state} />
            </>
          )}
        </Show>
      </div>
    </ResizableSplit>
  )
}
