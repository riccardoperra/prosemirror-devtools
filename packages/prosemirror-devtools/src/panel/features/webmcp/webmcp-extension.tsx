import type { BadgeTone } from '@codeui/styles/badge'
import { createMemo, createSignal, For, onCleanup, untrack, Show, type JSX } from 'solid-js'
import { render } from 'solid-js/web'

import type { DevtoolsExtension } from '../../../core/extensions'
import {
  createWebMcpRecorder,
  type WebMcpCall,
  type WebMcpInspectorOptions,
  type WebMcpToolMetadata
} from '../../../core/webmcp'
import { formatMs } from '../../formatters'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { action } from '../../ui/controls'
import { EmptyState } from '../../ui/empty-state'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'
import { ViewSwitch } from '../../ui/view-switch'

import panelStyles from '../../panel.module.css'
import controlStyles from '../../ui/controls.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

type Recorder = ReturnType<typeof createWebMcpRecorder>

const callStatus = {
  pending: { label: 'Pending', tone: 'warning' },
  canceled: { label: 'Canceled', tone: undefined },
  succeeded: { label: 'Returned', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' }
} as const

const callSources = {
  webmcp: { label: 'Native WebMCP', short: 'Native' },
  'chrome-devtools-mcp': { label: 'Chrome DevTools MCP', short: 'Chrome MCP' }
} as const

const resultTones: Record<string, BadgeTone> = {
  available: 'success',
  passed: 'success',
  failed: 'danger',
  error: 'danger',
  expired: 'warning',
  inconclusive: 'warning',
  unobserved: 'warning',
  disabled: 'warning',
  unavailable: 'warning',
  truncated: 'warning'
}

function resultKind(call: WebMcpCall): string | undefined {
  return call.status === 'succeeded' ? call.resultKind : undefined
}

function callDuration(call: WebMcpCall): string {
  return 'duration' in call ? formatMs(call.duration) : ''
}

function ResultBadge(props: { kind: string; prefix?: boolean }): JSX.Element {
  return (
    <Badge tone={Object.hasOwn(resultTones, props.kind) ? resultTones[props.kind] : undefined}>
      {props.prefix ? `Result ${props.kind}` : props.kind}
    </Badge>
  )
}

function StatusBadge(props: { call: WebMcpCall }): JSX.Element {
  const status = () => callStatus[props.call.status]
  return <Badge tone={status().tone}>{status().label}</Badge>
}

function OutcomeBadge(props: { call: WebMcpCall }): JSX.Element {
  return (
    <Show when={resultKind(props.call)} fallback={<StatusBadge call={props.call} />}>
      {(kind) => <ResultBadge kind={kind()} />}
    </Show>
  )
}

function Payload(props: { label: string; value: string }): JSX.Element {
  return (
    <section aria-label={props.label} {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>{props.label}</span>
      </div>
      <pre class={controlStyles.pmCode}>{props.value}</pre>
    </section>
  )
}

function CallDetails(props: { call: WebMcpCall }): JSX.Element {
  const duration = () => callDuration(props.call)
  const outcome = () => {
    const call = props.call
    if (call.status === 'succeeded') return <Payload label="Result" value={call.output} />
    if (call.status === 'failed') return <Payload label="Error" value={call.error} />
    return undefined
  }

  return (
    <>
      <section aria-label="Call summary" {...ui.group}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>Call #{props.call.id}</span>
          <StatusBadge call={props.call} />
          <Show when={resultKind(props.call)}>
            {(kind) => <ResultBadge kind={kind()} prefix />}
          </Show>
          <Show when={duration()}>
            <Badge>{duration()}</Badge>
          </Show>
        </div>
        <div class={panelStyles.pmSectionBody}>
          <strong class={rowStyles.pmMono}>{props.call.name}</strong>
          <span {...ui.metadata}>
            {callSources[props.call.source].label} ·{' '}
            <time dateTime={new Date(props.call.timestamp).toISOString()}>
              {new Date(props.call.timestamp).toLocaleTimeString()}
            </time>
          </span>
          <Show when={props.call.status === 'succeeded' && props.call.resultReason}>
            {(reason) => (
              <p class={controlStyles.pmCallReason}>
                <strong>Reason</strong> {reason()}
              </p>
            )}
          </Show>
        </div>
        <p class={panelStyles.pmSectionNote}>
          The status reports whether the tool returned. The result kind reports what the evidence
          established.
        </p>
      </section>
      <Payload label="Input" value={props.call.input} />
      {outcome()}
    </>
  )
}

function CallHistory(props: { recorder: Recorder; calls: ReadonlyMap<number, WebMcpCall> }) {
  const [selectedId, setSelectedId] = createSignal<number | null>(null)
  const ids = createMemo(() => Array.from(props.calls.keys()).reverse())
  const selected = () => {
    const id = selectedId()
    const chosen = id === null ? undefined : props.calls.get(id)
    const first = ids()[0]
    return chosen ?? (first === undefined ? undefined : props.calls.get(first))
  }

  return (
    <ResizableSplit label="WebMCP call list width">
      <div {...ui.pane}>
        <div {...ui.panelHeading}>
          <span {...ui.sectionTitle}>Calls</span>
          <span class={surfaceStyles.pmSpacer} />
          <button
            aria-label="Clear WebMCP call history"
            {...action}
            disabled={props.calls.size === 0}
            onClick={() => {
              setSelectedId(null)
              props.recorder.clearCalls()
            }}
            type="button"
          >
            Clear
          </button>
        </div>
        <Show
          when={props.calls.size > 0}
          fallback={
            <EmptyState>No calls recorded from native WebMCP or Chrome DevTools MCP.</EmptyState>
          }
        >
          <ul aria-label="WebMCP call history" class={rowStyles.pmList}>
            <For each={ids()}>
              {(id) => (
                <Show when={props.calls.get(id)}>
                  {(call) => (
                    <li>
                      <button
                        aria-label={`Inspect ${call().name}, call #${call().id}`}
                        aria-pressed={selected()?.id === call().id}
                        class={rowStyles.pmListRow}
                        data-call-id={call().id}
                        onClick={() => setSelectedId(call().id)}
                        type="button"
                      >
                        <span class={rowStyles.pmMono}>#{call().id}</span>
                        <span class={cx(rowStyles.pmRowMain, rowStyles.pmRowStack)}>
                          <span class={cx(surfaceStyles.pmRowTitle, rowStyles.pmMono)}>
                            {call().name}
                          </span>
                          <span {...ui.metadata} title={callSources[call().source].label}>
                            {callSources[call().source].short} ·{' '}
                            {new Date(call().timestamp).toLocaleTimeString()}
                          </span>
                        </span>
                        <span class={rowStyles.pmRowAside}>
                          <OutcomeBadge call={call()} />
                          <Show when={callDuration(call())}>
                            {(duration) => <span {...ui.metadata}>{duration()}</span>}
                          </Show>
                        </span>
                      </button>
                    </li>
                  )}
                </Show>
              )}
            </For>
          </ul>
        </Show>
      </div>
      <div aria-label="WebMCP call details" {...ui.pane}>
        <Show
          when={selected()}
          fallback={
            <EmptyState>Calls from an agent appear here with their input and result.</EmptyState>
          }
        >
          {(call) => <CallDetails call={call()} />}
        </Show>
      </div>
    </ResizableSplit>
  )
}

function ToolList(props: { tools: readonly WebMcpToolMetadata[] }): JSX.Element {
  return (
    <ul class={rowStyles.pmList}>
      <For each={props.tools}>
        {(tool) => (
          <li class={panelStyles.pmSectionBody}>
            <strong class={rowStyles.pmMono}>{tool.name}</strong>
            <span class={rowStyles.pmMuted}>{tool.description}</span>
          </li>
        )}
      </For>
    </ul>
  )
}

function AvailableTools(props: { recorder: Recorder }): JSX.Element {
  const recorder = untrack(() => props.recorder)
  const [nativeTools, setNativeTools] = createSignal(recorder.tools())
  const [chrome, setChrome] = createSignal(recorder.chromeTools())
  onCleanup(recorder.tools.subscribe(() => setNativeTools(recorder.tools())))
  onCleanup(recorder.chromeTools.subscribe(() => setChrome(recorder.chromeTools())))
  const chromeState = (): { label: string; tone: BadgeTone | undefined } => {
    const exposure = chrome()
    if (!exposure) return { label: 'Not installed', tone: undefined }
    if (exposure.discoveredAt === null) return { label: 'Waiting for discovery', tone: 'warning' }
    return {
      label: `Discovered ${new Date(exposure.discoveredAt).toLocaleTimeString()}`,
      tone: 'success'
    }
  }

  return (
    <div {...ui.workspace}>
      <section aria-label="Native WebMCP tools" {...ui.group}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>Native WebMCP</span>
          <Badge tone={props.recorder.isSupported ? 'success' : undefined}>
            {props.recorder.isSupported ? 'Available' : 'Unavailable'}
          </Badge>
        </div>
        <Show
          when={nativeTools().length > 0}
          fallback={
            <p class={panelStyles.pmSectionNote}>
              {props.recorder.isSupported
                ? 'No WebMCP tools registered through this inspector.'
                : 'Native WebMCP is unavailable in this document, so no tools are registered with the browser.'}
            </p>
          }
        >
          <ToolList tools={nativeTools()} />
        </Show>
      </section>
      <section aria-label="Chrome DevTools MCP tools" {...ui.group}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>Chrome DevTools MCP</span>
          <Badge tone={chromeState().tone}>{chromeState().label}</Badge>
        </div>
        <Show
          when={chrome()}
          fallback={
            <p class={panelStyles.pmSectionNote}>
              No Chrome DevTools MCP bridge is connected to this inspector.
            </p>
          }
        >
          {(exposure) => (
            <>
              <Show when={exposure().discoveredAt === null}>
                <p class={panelStyles.pmSectionNote}>
                  Offered through devtoolstooldiscovery. A Chrome DevTools MCP client has not
                  discovered them yet.
                </p>
              </Show>
              <ToolList tools={exposure().tools} />
            </>
          )}
        </Show>
      </section>
    </div>
  )
}

function WebMcpView(props: { recorder: Recorder }): JSX.Element {
  const recorder = untrack(() => props.recorder)
  const [view, setView] = createSignal<'calls' | 'tools'>('calls')
  const [calls, setCalls] = createSignal(recorder.calls())
  const [toolCount, setToolCount] = createSignal(0)
  const countTools = () =>
    setToolCount(recorder.tools().length + (recorder.chromeTools()?.tools.length ?? 0))
  countTools()
  onCleanup(recorder.calls.subscribe(() => setCalls(recorder.calls())))
  onCleanup(recorder.tools.subscribe(countTools))
  onCleanup(recorder.chromeTools.subscribe(countTools))

  return (
    <div class={panelStyles.pmWebMcpLayout}>
      <div {...ui.toolbar}>
        <ViewSwitch
          label="WebMCP view"
          onChange={setView}
          options={[
            { value: 'calls', label: `Call history (${calls().size})` },
            { value: 'tools', label: `Available tools (${toolCount()})` }
          ]}
          value={view()}
        />
      </div>
      <Show when={view() === 'calls'} fallback={<AvailableTools recorder={recorder} />}>
        <CallHistory calls={calls()} recorder={recorder} />
      </Show>
    </div>
  )
}

export function createProseMirrorWebMcpInspector(options: WebMcpInspectorOptions = {}) {
  const recorder = createWebMcpRecorder(options)
  const { isSupported, registerTool, traceChromeToolCall, exposeChromeTools, dispose } = recorder
  const extension: DevtoolsExtension = {
    id: 'webmcp',
    panels: [
      {
        id: 'webmcp',
        title: 'WebMCP',
        requiresInstance: false,
        mount: (container) => render(() => <WebMcpView recorder={recorder} />, container)
      }
    ]
  }
  return {
    extension,
    isSupported,
    registerTool,
    traceChromeToolCall,
    exposeChromeTools,
    dispose
  }
}
