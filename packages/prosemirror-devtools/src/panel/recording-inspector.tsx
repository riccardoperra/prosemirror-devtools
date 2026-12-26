import { createEffect, createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import type { DevtoolsTheme } from '../core/types'
import { resolveInspectionLimits, serializeInspectionValue } from '../inspection/serialization'
import type { InspectionQuery, InspectionReadPoint, InspectionResult } from '../inspection/types'
import { createProseMirrorRecordingClient } from '../recordings/client'
import type { ProseMirrorRecording } from '../recordings/types'
import { usePanelDocument } from './hooks/use-panel-document'
import { useResolvedTheme } from './hooks/use-resolved-theme'
import type { ProseMirrorDevtoolsPanelStyle } from './panel.types'
import { cx } from './styles'
import { Badge } from './ui/badge'
import { selectField } from './ui/controls'
import { CopyDiagnosticContext } from './ui/copy-diagnostic-context'
import { EmptyState } from './ui/empty-state'
import { InspectionReadout } from './ui/inspection-readout'
import * as ui from './ui/layout'
import { ViewSwitch } from './ui/view-switch'

import panelStyles from './panel.module.css'
import navigationStyles from './shell/navigation.module.css'
import dataStyles from './ui/data.module.css'

export interface RecordingInspectorProps {
  recording: ProseMirrorRecording
  theme?: DevtoolsTheme
  className?: string
  style?: ProseMirrorDevtoolsPanelStyle
  styleTarget?: Document
}

type RecordingQueryKind = Exclude<InspectionQuery['kind'], 'contribution'>
const queries: readonly { kind: RecordingQueryKind; title: string }[] = [
  { kind: 'document', title: 'Document' },
  { kind: 'selection', title: 'Selection' },
  { kind: 'transaction', title: 'Dispatch details' },
  { kind: 'contributions', title: 'Inspector projections' },
  { kind: 'transactions', title: 'Dispatch summaries' },
  { kind: 'schema', title: 'Schema' },
  { kind: 'plugins', title: 'Plugins' },
  { kind: 'events', title: 'Events' },
  { kind: 'decorations', title: 'Decorations' },
  { kind: 'nodeViews', title: 'NodeViews' },
  { kind: 'capabilities', title: 'Capabilities' }
]

function useRecording(recording: () => ProseMirrorRecording) {
  const client = createMemo(() => createProseMirrorRecordingClient(recording()))
  const [selectedPoint, setSelectedPoint] = createSignal('current')
  const [phase, setPhase] = createSignal<'before' | 'after'>('after')
  const [kind, setKind] = createSignal<RecordingQueryKind>('document')
  createEffect(() => {
    client()
    setSelectedPoint('current')
    setPhase('after')
    setKind('document')
  })
  const editor = createMemo(() => client().listEditors()[0])
  const point = createMemo<InspectionResult<InspectionReadPoint> | undefined>(() => {
    const target = editor()?.target
    if (!target) return undefined
    return client().pin({
      target,
      at:
        selectedPoint() === 'current'
          ? { kind: 'current' }
          : { kind: 'transaction', id: Number(selectedPoint()), phase: phase() }
    })
  })
  const query = createMemo<InspectionQuery | undefined>(() => {
    const selected = kind()
    if (selected === 'transaction')
      return selectedPoint() === 'current'
        ? undefined
        : { kind: selected, id: Number(selectedPoint()) }
    return { kind: selected }
  })
  const result = createMemo(() => {
    const pinned = point()
    const selected = query()
    if (!pinned || !selected) return undefined
    return pinned.kind === 'available'
      ? client().read({ point: pinned.value, query: selected })
      : pinned
  })
  const label = (): string =>
    queries.find((entry) => entry.kind === kind())?.title ?? 'Recorded evidence'
  const context = (): string => {
    const value = serializeInspectionValue(
      {
        version: 1,
        source: client().source,
        target: editor()?.target ?? null,
        recordingId: recording().id,
        origin: recording().origin,
        point: point()?.point ?? null,
        query: query() ?? null,
        coverage: result()?.coverage ?? null
      },
      resolveInspectionLimits({ maxBytes: 16_000, maxNodes: 2_000, maxStringLength: 2_000 })
    )
    return JSON.stringify(
      value.kind === 'available' ? value.value : { kind: value.kind, reason: value.reason }
    )
  }

  return {
    client,
    selectedPoint,
    setSelectedPoint,
    phase,
    setPhase,
    kind,
    setKind,
    context,
    result,
    label
  }
}

export function RecordingInspector(props: RecordingInspectorProps): JSX.Element {
  const ownerDocument = usePanelDocument(() => props.styleTarget)
  const theme = useResolvedTheme(() => props.theme ?? 'system', ownerDocument)
  const recording = createMemo(() => props.recording)
  const {
    client,
    selectedPoint,
    setSelectedPoint,
    phase,
    setPhase,
    kind,
    setKind,
    context,
    result,
    label
  } = useRecording(recording)
  return (
    <section
      aria-label="ProseMirror recording inspector"
      class={cx(panelStyles.pmDevtools, props.className)}
      data-theme={theme()}
      data-prosemirror-ui=""
      data-cui-theme={theme()}
      data-density="comfortable"
      style={props.style}
    >
      <div {...ui.workspace}>
        <header class={navigationStyles.pmHeader}>
          <div {...ui.toolbar}>
            <span {...ui.sectionTitle}>Diagnostic recording</span>
            <Badge tone="warning">Offline source</Badge>
            <span>{props.recording.editor.label}</span>
          </div>
          <p {...ui.note}>
            Read-only source {client().source.id}. Recording {props.recording.id}. These
            observations do not attest to an action in the current browser.
          </p>
          <div {...ui.toolbar}>
            <label>
              Read point{' '}
              <select
                aria-label="Recording read point"
                {...selectField}
                value={selectedPoint()}
                onChange={(event) => setSelectedPoint(event.currentTarget.value)}
              >
                <option value="current">Recorded current point</option>
                <For each={props.recording.dispatches}>
                  {(dispatch) => (
                    <option value={dispatch.id}>
                      Dispatch #{dispatch.id}
                      {dispatch.kind === 'unavailable' ? ` (${dispatch.result.kind})` : ''}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <Show when={selectedPoint() !== 'current'}>
              <ViewSwitch
                label="Recorded dispatch phase"
                onChange={setPhase}
                options={[
                  { value: 'before', label: 'Before dispatch' },
                  { value: 'after', label: 'After dispatch' }
                ]}
                value={phase()}
              />
            </Show>
            <label>
              Evidence{' '}
              <select
                aria-label="Recording evidence query"
                {...selectField}
                value={kind()}
                onChange={(event) => {
                  const selected = queries.find(({ kind }) => kind === event.currentTarget.value)
                  if (selected) setKind(selected.kind)
                }}
              >
                <For each={queries}>
                  {(entry) => <option value={entry.kind}>{entry.title}</option>}
                </For>
              </select>
            </label>
            <CopyDiagnosticContext read={context} ownerDocument={ownerDocument()} />
          </div>
        </header>

        <Show
          when={result()}
          fallback={
            <EmptyState role="status">
              Choose a dispatch read point to inspect its details.
            </EmptyState>
          }
        >
          {(value) => <InspectionReadout label={label()} result={value()} />}
        </Show>
        <RecordingOrigin recording={props.recording} />
      </div>
    </section>
  )
}

function RecordingOrigin(props: { recording: ProseMirrorRecording }): JSX.Element {
  return (
    <details class={dataStyles.pmDisclosure} aria-label="Recording origin and omissions">
      <summary>Recording origin and omissions</summary>
      <p {...ui.note}>
        Origin editor {props.recording.origin.target.editorId}, session{' '}
        {props.recording.origin.target.sessionId}, generation{' '}
        {props.recording.origin.target.generation}. Captured{' '}
        {new Date(props.recording.createdAt).toISOString()}.
      </p>
      <ul>
        <For each={props.recording.omissions}>
          {(entry) => (
            <li>
              <strong>{entry.scope}</strong>. {entry.reason}
            </li>
          )}
        </For>
      </ul>
    </details>
  )
}
