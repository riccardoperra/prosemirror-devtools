import { createMemo, For, Show, type JSX } from 'solid-js'

import type { DevtoolsDiagnosticEvent } from '../../../core/diagnostics'
import type { TransactionRecord } from '../../../core/types'
import { formatDateTime, formatMs } from '../../formatters'
import { JsonTree } from '../../json-tree'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { action, wrapAction } from '../../ui/controls'
import * as ui from '../../ui/layout'
import { DispatchEffects } from '../dispatch/dispatch-effects'
import { EVENT_PAGE_SIZE, eventSource, eventStatus } from './use-events'

import panelStyles from '../../panel.module.css'
import controlStyles from '../../ui/controls.module.css'
import rowStyles from '../../ui/rows.module.css'

const eventTones = {
  error: 'danger',
  handled: 'success',
  unhandled: undefined,
  unknown: undefined
} as const
const eventStatusLabels = {
  handled: 'Handled',
  unhandled: 'Unhandled',
  unknown: 'No result',
  error: 'Error'
} as const

export function EventStatusBadge(props: { event: DevtoolsDiagnosticEvent }): JSX.Element {
  const status = () => eventStatus(props.event)
  return <Badge tone={eventTones[status()]}>{eventStatusLabels[status()]}</Badge>
}

interface EventDetailsProps {
  event: DevtoolsDiagnosticEvent
  events: readonly DevtoolsDiagnosticEvent[]
  onSelect: (id: number) => void
  retainedDispatch?:
    | ((dispatch: DevtoolsDiagnosticEvent['dispatches'][number]) => TransactionRecord | undefined)
    | undefined
  onInspectDispatch?:
    | ((dispatch: DevtoolsDiagnosticEvent['dispatches'][number]) => void)
    | undefined
  onInspectPlugin?: ((key: string) => void) | undefined
}

export function EventDetails(props: EventDetailsProps): JSX.Element {
  const parent = createMemo(() => props.events.find((event) => event.id === props.event.parentId))
  const children = createMemo(() =>
    props.events.filter((event) => event.parentId === props.event.id)
  )
  const visibleChildren = createMemo(() => children().slice(0, EVENT_PAGE_SIZE))
  const details = createMemo(() => ({
    id: props.event.id,
    kind: props.event.kind,
    name: props.event.name,
    pluginKey: props.event.pluginKey,
    pluginLabel: props.event.pluginLabel,
    handled: props.event.handled,
    durationMs: props.event.duration,
    dispatches: props.event.dispatches,
    metadata: props.event.metadata
  }))

  return (
    <>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>Call #{props.event.id}</span>
        <EventStatusBadge event={props.event} />
        <Badge>{formatMs(props.event.duration)}</Badge>
      </div>
      <div class={cx(panelStyles.pmSectionBody, panelStyles.pmSectionBodyStart)}>
        <strong class={rowStyles.pmMono}>{props.event.name}</strong>
        <p>{eventSource(props.event)}</p>
        <Show when={props.onInspectPlugin && props.event.pluginKey}>
          {(key) => (
            <button type="button" {...action} onClick={() => props.onInspectPlugin?.(key())}>
              Inspect plugin {props.event.pluginLabel ?? key()}
            </button>
          )}
        </Show>
        <time dateTime={new Date(props.event.timestamp).toISOString()}>
          {formatDateTime(props.event.timestamp)}
        </time>
      </div>
      <Show when={props.event.error !== null}>
        <div {...ui.group}>
          <div {...ui.sectionHeading}>
            <span {...ui.sectionTitle}>Thrown error</span>
          </div>
          <pre class={controlStyles.pmCode}>{props.event.error}</pre>
        </div>
      </Show>
      <div {...ui.group}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>Observed call chain</span>
        </div>
        <div class={cx(panelStyles.pmSectionBody, panelStyles.pmSectionBodyLoose)}>
          <Show
            when={props.event.parentId !== null}
            fallback={<span>Top-level observed call.</span>}
          >
            <Show
              when={parent()}
              fallback={<span>Parent #{props.event.parentId} is outside the retained trace.</span>}
            >
              {(event) => (
                <button {...wrapAction} onClick={() => props.onSelect(event().id)} type="button">
                  Parent #{event().id}: {event().name}
                </button>
              )}
            </Show>
          </Show>
          <For each={visibleChildren()}>
            {(event) => (
              <button {...wrapAction} onClick={() => props.onSelect(event.id)} type="button">
                Nested #{event.id}: {event.name}
              </button>
            )}
          </For>
          <Show when={children().length > visibleChildren().length}>
            <span>
              {children().length - visibleChildren().length} more nested calls are available in the
              call list.
            </span>
          </Show>
        </div>
      </div>
      <EventDispatches {...props} />
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>Captured callback details</span>
      </div>
      <JsonTree defaultExpandedDepth={1} value={details()} />
    </>
  )
}

function EventDispatches(props: EventDetailsProps): JSX.Element {
  return (
    <div {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>Dispatches during this call</span>
      </div>
      <div class={cx(panelStyles.pmSectionBody, panelStyles.pmSectionBodyLoose)}>
        <Show
          when={props.event.dispatches.length > 0}
          fallback={<span>No dispatch observed.</span>}
        >
          <For each={props.event.dispatches.slice(0, EVENT_PAGE_SIZE)}>
            {(dispatch) => {
              const record = createMemo(() => props.retainedDispatch?.(dispatch))
              return (
                <div>
                  <Show
                    when={props.onInspectDispatch}
                    fallback={
                      <Badge tone="info">
                        {dispatch.instanceId} · #{dispatch.id}
                      </Badge>
                    }
                  >
                    <button
                      type="button"
                      {...action}
                      aria-label={`Inspect dispatch #${dispatch.id} in ${dispatch.instanceId}`}
                      disabled={!record()}
                      onClick={() => props.onInspectDispatch?.(dispatch)}
                    >
                      {dispatch.instanceId} · #{dispatch.id}
                    </button>
                  </Show>
                  <Show when={record()}>
                    {(retained) => <DispatchEffects record={retained()} />}
                  </Show>
                </div>
              )
            }}
          </For>
          <Show when={props.event.dispatches.length > EVENT_PAGE_SIZE}>
            <span>
              {props.event.dispatches.length - EVENT_PAGE_SIZE} more IDs in captured callback
              details below.
            </span>
          </Show>
        </Show>
      </div>
      <Show when={props.event.dispatches.length > 0}>
        <p {...ui.note}>
          Open a retained dispatch in Transactions. Unavailable links belong to a cleared, expired,
          or different editor session.
        </p>
      </Show>
    </div>
  )
}
