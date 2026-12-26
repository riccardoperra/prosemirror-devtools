import { For, Show, type JSX } from 'solid-js'

import type { DevtoolsDiagnosticEvent } from '../../../core/diagnostics'
import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { formatMs } from '../../formatters'
import { useOptionalPanelContext } from '../../panel-provider'
import { cx } from '../../styles'
import { action, searchField, filterField } from '../../ui/controls'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'
import { EventDetails, EventStatusBadge } from './event-details'
import { eventSource, useEvents, type EventStatus } from './use-events'

import panelStyles from '../../panel.module.css'
import controlStyles from '../../ui/controls.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

const SETUP_EXAMPLE = `const session = createProseMirrorDevtoolsSession({
  id: "editor",
  diagnostics: true,
});
const state = EditorState.create({
  schema,
  plugins: session.instrumentPlugins(plugins),
});
const view = new EditorView(element, { state });
session.attach(view);`

const COMMAND_EXAMPLE = `const run = () => toggleBold(view.state, view.dispatch, view);
session.diagnostics
  ? session.diagnostics.traceCommand("Bold", run)
  : run();`

function EventsSetup(): JSX.Element {
  return (
    <div {...ui.setup}>
      <h3>Enable event and command tracing</h3>
      <p>
        Opt into diagnostics and instrument plugins before creating the editor. Handler calls appear
        even when they do not dispatch a transaction.
      </p>
      <pre class={cx(rowStyles.pmMono, panelStyles.pmSetupCode)}>{SETUP_EXAMPLE}</pre>
      <h4>Name application commands</h4>
      <p>Wrap a command invocation to distinguish it from anonymous keymap callbacks.</p>
      <pre class={cx(rowStyles.pmMono, panelStyles.pmSetupCode)}>{COMMAND_EXAMPLE}</pre>
      <p>Call session.dispose() when destroying the editor.</p>
      <p>
        Uninstrumented handlers are outside this trace. Clipboard content and DOM events are not
        retained.
      </p>
    </div>
  )
}

type Events = ReturnType<typeof useEvents>

function EventFilters(props: { events: Events }): JSX.Element {
  return (
    <div {...ui.panelHeading}>
      <span {...ui.sectionTitle}>Observed calls</span>
      <span class={surfaceStyles.pmSpacer} />
      <button
        aria-pressed={props.events.followingLatest()}
        {...action}
        onClick={() => props.events.followLatest()}
        type="button"
      >
        Follow latest
      </button>
      <button
        aria-label="Clear event and command trace"
        {...action}
        disabled={props.events.events().length === 0}
        onClick={() => props.events.clear()}
        type="button"
      >
        Clear
      </button>
      <input
        aria-label="Search events and commands"
        {...searchField}
        onInput={(event) => {
          props.events.setQuery(event.currentTarget.value)
          props.events.followLatest()
        }}
        placeholder="Search handler, command, plugin…"
        value={props.events.query()}
      />
      <div class={controlStyles.pmFilterGrid}>
        <select
          aria-label="Filter event source"
          {...filterField}
          onChange={(event) => {
            props.events.setPlugin(event.currentTarget.value)
            props.events.followLatest()
          }}
          value={props.events.plugin()}
        >
          <option value="">All plugins and commands</option>
          <option value="commands">Application commands</option>
          <For each={props.events.plugins()}>
            {(plugin) => <option value={`plugin:${plugin.key}`}>{plugin.label}</option>}
          </For>
        </select>
        <select
          aria-label="Filter handled status"
          {...filterField}
          onChange={(event) => {
            props.events.setStatus(event.currentTarget.value as EventStatus | '')
            props.events.followLatest()
          }}
          value={props.events.status()}
        >
          <option value="">All outcomes</option>
          <option value="handled">Handled</option>
          <option value="unhandled">Unhandled</option>
          <option value="unknown">No boolean result</option>
          <option value="error">Errors</option>
        </select>
      </div>
    </div>
  )
}

function emptyEventsMessage(events: Events): string {
  if (events.events().length) return 'No calls match these filters.'
  if (events.uninstrumented())
    return 'No traced commands recorded. Handler calls are not captured in this session.'
  return 'No calls recorded. Use the editor’s keys, paste, or a named command. No transaction is required.'
}

export function EventsView(props: { instance: RegisteredProseMirrorInstance }): JSX.Element {
  const events = useEvents(() => props.instance)
  const panelContext = useOptionalPanelContext()
  const inspection = panelContext?.inspection
  const data = panelContext?.data.data
  const retainedDispatch = (dispatch: DevtoolsDiagnosticEvent['dispatches'][number]) => {
    const target = data?.instance(dispatch.instanceId)()
    return target?.transactions.find(
      (record) =>
        record.id === dispatch.id &&
        (dispatch.sessionId !== undefined
          ? record.sessionId === dispatch.sessionId
          : target.view === props.instance.view) &&
        (dispatch.generation === undefined ||
          dispatch.generation === target.inspection?.target.generation)
    )
  }

  return (
    <Show when={events.controller()} fallback={<EventsSetup />}>
      <ResizableSplit label="Observed calls width">
        <div {...ui.pane}>
          <EventFilters events={events} />
          <Show
            when={events.uninstrumented()}
            fallback={
              <p {...ui.note}>
                Invocation order. Instrumented callbacks and named commands only; uninstrumented
                handlers are outside this trace.
              </p>
            }
          >
            {(reason) => (
              <p {...ui.warning} role="note">
                {reason()}
              </p>
            )}
          </Show>
          <Show
            when={events.visible().length > 0}
            fallback={<EmptyState>{emptyEventsMessage(events)}</EmptyState>}
          >
            <ul aria-label="Observed event and command calls" class={rowStyles.pmList}>
              <For each={events.visible()}>
                {(event) => (
                  <li>
                    <button
                      aria-label={`Inspect ${event.name}, call #${event.id}`}
                      aria-pressed={events.selected()?.id === event.id}
                      class={rowStyles.pmListRow}
                      data-event-id={event.id}
                      onClick={() => events.select(event.id)}
                      type="button"
                    >
                      <span class={rowStyles.pmMono}>#{event.id}</span>
                      <span class={cx(rowStyles.pmRowMain, rowStyles.pmRowStack)}>
                        <span class={cx(surfaceStyles.pmRowTitle, rowStyles.pmMono)}>
                          {event.name}
                        </span>
                        <span {...ui.metadata}>
                          {eventSource(event)}
                          {event.parentId === null ? '' : ` · parent #${event.parentId}`}
                        </span>
                      </span>
                      <span class={rowStyles.pmRowAside}>
                        <EventStatusBadge event={event} />
                        <span {...ui.metadata}>{formatMs(event.duration)}</span>
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
            <div {...ui.toolbar}>
              <button
                {...action}
                disabled={events.page() >= events.pageCount() - 1}
                onClick={() => events.setPage(events.page() + 1)}
                type="button"
              >
                Older calls
              </button>
              <button
                {...action}
                disabled={events.page() === 0}
                onClick={() => events.setPage(events.page() - 1)}
                type="button"
              >
                Newer calls
              </button>
              <span>
                {events.pageStart() + 1}–{events.pageEnd()} of {events.filtered().length}
              </span>
            </div>
          </Show>
        </div>
        <div aria-label="Event and command details" {...ui.pane}>
          <Show
            when={events.selected()}
            fallback={
              <EmptyState>Select an observed call to inspect its result and dispatches.</EmptyState>
            }
          >
            {(event) => (
              <EventDetails
                event={event()}
                events={events.events()}
                onSelect={events.select}
                retainedDispatch={retainedDispatch}
                onInspectDispatch={
                  inspection
                    ? (dispatch) => {
                        if (retainedDispatch(dispatch))
                          inspection.selectTransaction({
                            instanceId: dispatch.instanceId,
                            id: dispatch.id,
                            panel: 'history'
                          })
                      }
                    : undefined
                }
                onInspectPlugin={inspection?.selectPlugin}
              />
            )}
          </Show>
        </div>
      </ResizableSplit>
    </Show>
  )
}
