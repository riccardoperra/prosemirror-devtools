import { For, Show, type JSX } from 'solid-js'

import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { countLabel, formatMs, formatTime } from '../../formatters'
import { JsonTree } from '../../json-tree'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { action, dataTable, selectField } from '../../ui/controls'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'
import { ViewSwitch } from '../../ui/view-switch'
import { useDecorations } from './use-decorations'

import panelStyles from '../../panel.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

const SETUP = `import { createProseMirrorDevtoolsSession } from "prosemirror-inspector/core";

const session = createProseMirrorDevtoolsSession({
  id: "editor",
  diagnostics: true,
});
const state = EditorState.create({
  schema,
  plugins: session.instrumentPlugins(plugins),
});
const view = new EditorView(element, { state });
session.attach(view);
// On teardown: session.dispose(); view.destroy();`

function DiagnosticsSetup(): JSX.Element {
  return (
    <div {...ui.setup}>
      <h2>Enable decoration diagnostics</h2>
      <p>
        Opt in before creating the editor to observe decoration results and NodeView lifecycles as
        instrumented plugin hooks run.
      </p>
      <pre
        aria-label="Decoration diagnostics setup"
        class={cx(rowStyles.pmMono, panelStyles.pmSetupCode, panelStyles.pmPreWrap)}
      >
        {SETUP}
      </pre>
      <p class={rowStyles.pmMuted}>
        Only instrumented plugin props are observed. The inspector does not invoke hooks or change
        editor content.
      </p>
    </div>
  )
}

type Observations = ReturnType<typeof useDecorations>

function ObservationList(model: Observations): JSX.Element {
  return (
    <div {...ui.pane}>
      <Show when={model.totalRows() > 0} fallback={<EmptyState>{model.emptyMessage()}</EmptyState>}>
        <ul
          aria-label={
            model.mode() === 'decorations' ? 'Observed decorations' : 'Observed NodeViews'
          }
          class={rowStyles.pmList}
        >
          <Show when={model.mode() === 'decorations'}>
            <For each={model.rangeList().rows}>
              {(item) => (
                <li>
                  <button
                    aria-pressed={model.selectedRange()?.id === item.id}
                    class={rowStyles.pmListRow}
                    onClick={() => {
                      model.setRangeId(item.id)
                      model.resetOverlay()
                    }}
                    type="button"
                  >
                    <span class={rowStyles.pmRowMain}>
                      <span {...ui.rowTitle}>{item.source.pluginLabel}</span>
                      <span class={cx(surfaceStyles.pmRowDetail, rowStyles.pmMono)}>
                        {item.range.from}–{item.range.to}
                      </span>
                    </span>
                    <Badge>{item.range.kind}</Badge>
                    <Show when={item.source.stale}>
                      <Badge tone="warning">stale</Badge>
                    </Show>
                  </button>
                </li>
              )}
            </For>
          </Show>
          <Show when={model.mode() === 'nodeViews'}>
            <For each={model.visibleNodeViews()}>
              {(item) => (
                <li>
                  <button
                    aria-pressed={model.selectedNodeView()?.id === item.id}
                    class={rowStyles.pmListRow}
                    onClick={() => model.setNodeViewId(item.id)}
                    type="button"
                  >
                    <span class={rowStyles.pmRowMain}>
                      <span {...ui.rowTitle}>
                        {item.nodeType} #{item.id}
                      </span>
                      <span {...ui.metadata}>
                        {item.pluginLabel} · {item.updates} updates
                      </span>
                    </span>
                    <Badge tone={item.destroyed ? undefined : 'success'}>
                      {item.destroyed ? 'destroyed' : 'live'}
                    </Badge>
                  </button>
                </li>
              )}
            </For>
          </Show>
        </ul>
        <Show when={model.totalRows() > model.visibleCount()}>
          <button class={rowStyles.pmListRow} onClick={() => model.showMore()} type="button">
            Show more ({model.totalRows() - model.visibleCount()} remaining)
          </button>
        </Show>
      </Show>
    </div>
  )
}

function ObservationDetails(model: Observations): JSX.Element {
  return (
    <div {...ui.pane}>
      <Show when={model.mode() === 'decorations'}>
        <Show
          when={model.selectedRange()}
          fallback={
            <EmptyState>Select a decoration to inspect its captured range and spec.</EmptyState>
          }
        >
          {(selected) => (
            <>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>{selected().source.pluginLabel}</span>
                <Badge>{selected().range.kind}</Badge>
                <Badge tone={selected().source.stale ? 'warning' : 'success'}>
                  {selected().source.stale ? 'stale' : 'current document'}
                </Badge>
              </div>
              <div {...ui.metrics}>
                <Badge>from {selected().range.from}</Badge>
                <Badge>to {selected().range.to}</Badge>
                <Badge>observed {formatTime(selected().source.observedAt)}</Badge>
              </div>
              <div {...ui.panelHeading}>
                <button
                  aria-pressed={model.overlay()}
                  {...action}
                  disabled={selected().source.stale}
                  onClick={() => model.toggleOverlay()}
                  type="button"
                >
                  {model.overlay() ? 'Hide positions in editor' : 'Show positions in editor'}
                </button>
                <span class={rowStyles.pmMuted}>Multiline ranges show their endpoints.</span>
              </div>
              <Show when={selected().source.stale}>
                <p {...ui.warning}>
                  These positions belong to an older document. Overlay is unavailable until the
                  plugin produces a fresh result.
                </p>
              </Show>
              <Show when={model.overlayError()}>
                <p role="status" {...ui.warning}>
                  {model.overlayError()}
                </p>
              </Show>
              <JsonTree
                name="Decoration spec"
                defaultExpandedDepth={0}
                value={selected().range.spec}
              />
              <p class={panelStyles.pmSectionNote}>
                Source: {selected().source.pluginKey}. Values are captured observations; inspecting
                them does not call the plugin.
              </p>
            </>
          )}
        </Show>
      </Show>
      <Show when={model.mode() === 'nodeViews'}>
        <Show
          when={model.selectedNodeView()}
          fallback={<EmptyState>Select a NodeView to inspect its observed lifecycle.</EmptyState>}
        >
          {(selected) => (
            <>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>
                  {selected().nodeType} #{selected().id}
                </span>
                <Badge tone={selected().destroyed ? undefined : 'success'}>
                  {selected().destroyed ? 'destroyed' : 'live'}
                </Badge>
              </div>
              <table aria-label="Selected NodeView lifecycle" {...dataTable}>
                <tbody>
                  <tr>
                    <th scope="row">Plugin</th>
                    <td>{selected().pluginLabel}</td>
                  </tr>
                  <tr>
                    <th scope="row">Last observed position</th>
                    <td>{selected().position ?? 'unavailable'}</td>
                  </tr>
                  <tr>
                    <th scope="row">Updates</th>
                    <td>{selected().updates}</td>
                  </tr>
                  <tr>
                    <th scope="row">Destroys</th>
                    <td>{selected().destroys}</td>
                  </tr>
                  <tr>
                    <th scope="row">Total observed time</th>
                    <td>{formatMs(selected().totalDuration)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Last observed time</th>
                    <td>{formatMs(selected().lastDuration)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Created</th>
                    <td>{formatTime(selected().createdAt)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Last observed</th>
                    <td>{formatTime(selected().updatedAt)}</td>
                  </tr>
                </tbody>
              </table>
              <Show when={selected().error}>
                <p {...ui.warning} role="status">
                  {selected().error}
                </p>
              </Show>
              <JsonTree name="NodeView observation" defaultExpandedDepth={0} value={selected()} />
              <p class={panelStyles.pmSectionNote}>
                Counts cover retained, instrumented NodeViews. Positions and status reflect the last
                observed lifecycle callback.
              </p>
            </>
          )}
        </Show>
      </Show>
    </div>
  )
}

export function DecorationsView(props: { instance: RegisteredProseMirrorInstance }): JSX.Element {
  const model = useDecorations(() => props.instance)
  const {
    diagnostics,
    mode,
    setMode,
    plugin,
    setPlugin,
    kind,
    setKind,
    plugins,
    rangeList,
    nodeViews,
    counts,
    resetList
  } = model
  return (
    <Show when={diagnostics()} fallback={<DiagnosticsSetup />}>
      <div class={panelStyles.pmColumnFill}>
        <div {...ui.toolbar}>
          <ViewSwitch
            label="Decoration diagnostics view"
            onChange={(next) => {
              setMode(next)
              resetList()
            }}
            options={[
              { value: 'decorations', label: `Decorations ${rangeList().total}` },
              { value: 'nodeViews', label: `Node views ${nodeViews().length}` }
            ]}
            value={mode()}
          />
          <select
            aria-label="Filter diagnostics by plugin"
            {...selectField}
            onChange={(event) => {
              setPlugin(event.currentTarget.value)
              resetList()
            }}
            value={plugin()}
          >
            <option value="">All plugins</option>
            <For each={plugins()}>{([key, label]) => <option value={key}>{label}</option>}</For>
          </select>
          <Show when={mode() === 'decorations'}>
            <select
              aria-label="Filter decoration type"
              {...selectField}
              onChange={(event) => {
                setKind(event.currentTarget.value)
                resetList()
              }}
              value={kind()}
            >
              <option value="all">All decoration types</option>
              <option value="inline">Inline</option>
              <option value="node">Node</option>
              <option value="widget">Widget</option>
            </select>
          </Show>
        </div>
        <Show when={mode() === 'nodeViews'}>
          <div aria-label="Retained NodeView lifecycle counts" {...ui.metrics}>
            <Badge>{nodeViews().length} retained creations</Badge>
            <Badge tone="success">{counts().live} live</Badge>
            <Badge>{countLabel(counts().updates, 'update')}</Badge>
            <Badge>{countLabel(counts().destroys, 'destroy')}</Badge>
            <span class={surfaceStyles.pmSpacer} />
            <button
              {...action}
              disabled={nodeViews().length === 0}
              onClick={() => diagnostics()?.clearNodeViews()}
              title="Reset counters for all plugins, retain live views, and remove destroyed records"
              type="button"
            >
              Reset counters
            </button>
          </div>
        </Show>
        <ResizableSplit label="Rendering list width">
          <ObservationList {...model} />
          <ObservationDetails {...model} />
        </ResizableSplit>
      </div>
    </Show>
  )
}
