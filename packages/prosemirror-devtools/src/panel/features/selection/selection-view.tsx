import type { Node as ProseMirrorNode, ResolvedPos } from 'prosemirror-model'
import { NodeSelection, type Selection, type EditorState } from 'prosemirror-state'
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { useOptionalPanelContext } from '../../panel-provider'
import { readInstanceState } from '../../store/instance-state'
import { Badge } from '../../ui/badge'
import { numberField } from '../../ui/controls'
import { Field, fields } from '../../ui/field'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'
import { nodeColor } from '../state/document-boxes'
import type { PositionNodeRef } from './position'
import { NodeRef, NodeChipContent, MarkList, PositionCard } from './position-card'

import panelStyles from '../../panel.module.css'
import controlStyles from '../../ui/controls.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'
import documentStyles from '../state/document.module.css'

const MAX_SLICE_NODES = 12
const MAX_SLICE_TEXT = 160

function selectionKind(selection: Selection): string {
  return String(selection.toJSON().type ?? selection.constructor.name)
}

function SelectionSummary(props: {
  state: EditorState
  onInspect: ((ref: PositionNodeRef) => void) | undefined
}): JSX.Element {
  const selection = () => props.state.selection
  const backward = (): boolean => selection().anchor > selection().head
  const size = (): number => selection().to - selection().from
  const selectedNode = createMemo((): PositionNodeRef | null => {
    const current = selection()
    return current instanceof NodeSelection
      ? {
          node: current.node,
          from: current.from,
          to: current.to,
          target: current.from,
          isRoot: false
        }
      : null
  })
  const marks = createMemo(() => {
    const stored = props.state.storedMarks
    if (stored) return { marks: stored, source: 'stored' }
    if (selection().empty) return { marks: selection().$head.marks(), source: 'at cursor' }
    return {
      marks: selection().$from.marksAcross(selection().$to) ?? [],
      source: 'across selection'
    }
  })
  const content = createMemo(() => {
    if (selection().empty) return null
    const slice = selection().content()
    const nodes: ProseMirrorNode[] = []
    slice.content.forEach((node) => nodes.push(node))
    const text = slice.content.textBetween(0, slice.content.size, '\n', '￼')
    return {
      text: text.length > MAX_SLICE_TEXT ? `${text.slice(0, MAX_SLICE_TEXT)}…` : text,
      nodes: nodes.slice(0, MAX_SLICE_NODES),
      more: Math.max(0, nodes.length - MAX_SLICE_NODES),
      openStart: slice.openStart,
      openEnd: slice.openEnd
    }
  })
  const json = () => JSON.stringify(selection().toJSON(), null, 2)

  return (
    <div {...ui.pane}>
      <div {...ui.panelHeading}>
        <span {...ui.sectionTitle}>Selection</span>
        <Badge tone="info">{selectionKind(selection())}</Badge>
      </div>
      <section aria-label="Selection summary" {...ui.group}>
        <dl {...fields}>
          <Field label="range">
            <span>
              {selection().from}–{selection().to}
            </span>
            <span class={rowStyles.pmMuted}>
              {selection().empty ? 'empty' : `${size()} ${size() === 1 ? 'position' : 'positions'}`}
              <Show when={!selection().empty}>{backward() ? ' · backward' : ' · forward'}</Show>
            </span>
          </Field>
          <Show when={selectedNode()}>
            <Field label="node">
              <NodeRef onInspect={props.onInspect} value={selectedNode()} />
            </Field>
          </Show>
          <Show when={selection().ranges.length > 1}>
            <Field label="ranges">
              {selection()
                .ranges.map(({ $from, $to }) => `${$from.pos}–${$to.pos}`)
                .join(', ')}
            </Field>
          </Show>
          <Field label="marks">
            <MarkList marks={marks().marks} />
            <span class={rowStyles.pmMuted} data-marks-source={marks().source}>
              {marks().source}
            </span>
          </Field>
        </dl>
      </section>
      <Show when={content()}>
        {(slice) => (
          <section aria-label="Selected content" {...ui.group}>
            <div {...ui.sectionHeading}>
              <span {...ui.sectionTitle}>Content</span>
              <span class={rowStyles.pmMuted}>selection.content()</span>
            </div>
            <dl {...fields}>
              <Field label="text">
                <span class={panelStyles.pmWrapText}>{JSON.stringify(slice().text)}</span>
              </Field>
              <Field label="nodes">
                <For each={slice().nodes}>
                  {(node) => (
                    <span
                      class={documentStyles.pmDocBoxChip}
                      data-node-type={node.type.name}
                      style={{ '--pm-node-color': nodeColor(node.type.name) } as JSX.CSSProperties}
                    >
                      <span class={documentStyles.pmDocBoxChipMain}>
                        <NodeChipContent node={node} />
                      </span>
                    </span>
                  )}
                </For>
                <Show when={slice().more > 0}>
                  <span class={rowStyles.pmMuted}>and {slice().more} more</span>
                </Show>
              </Field>
              <Show when={slice().openStart > 0 || slice().openEnd > 0}>
                <Field label="open">
                  start {slice().openStart} · end {slice().openEnd}
                </Field>
              </Show>
            </dl>
          </section>
        )}
      </Show>
      <section aria-label="Selection JSON" {...ui.group}>
        <div {...ui.sectionHeading}>
          <span {...ui.sectionTitle}>JSON</span>
          <span class={rowStyles.pmMuted}>selection.toJSON()</span>
        </div>
        <pre class={controlStyles.pmCode}>{json()}</pre>
      </section>
    </div>
  )
}

export function SelectionView(props: { instance: RegisteredProseMirrorInstance }): JSX.Element {
  const state = createMemo(() => readInstanceState(props.instance))
  const selection = createMemo(() => state().selection)
  const [requested, setRequested] = createSignal('')
  const panelContext = useOptionalPanelContext()
  const inspection = panelContext?.inspection
  const navigation = panelContext?.navigation

  const probe = createMemo((): { position: ResolvedPos | null; error: string | null } => {
    const value = requested().trim()
    if (!value) return { position: null, error: null }
    const pos = Number(value)
    const max = state().doc.content.size
    return Number.isInteger(pos) && pos >= 0 && pos <= max
      ? { position: state().doc.resolve(pos), error: null }
      : { position: null, error: `Enter a whole position between 0 and ${max}.` }
  })

  function inspect(ref: PositionNodeRef): void {
    inspection?.selectPosition({ doc: state().doc, pos: ref.target, isRoot: ref.isRoot })
    navigation?.selectPanel('state')
  }
  function showSchema(pos: number): void {
    inspection?.selectPosition({ doc: state().doc, pos, isRoot: false })
    navigation?.selectPanel('schema')
  }
  const actions = {
    onInspect: navigation ? inspect : undefined,
    onSchema: navigation ? showSchema : undefined
  }

  return (
    <ResizableSplit label="Selection width">
      <SelectionSummary state={state()} onInspect={actions.onInspect} />
      <div {...ui.pane}>
        <div {...ui.panelHeading}>
          <span {...ui.sectionTitle}>Resolved positions</span>
          <span class={surfaceStyles.pmSpacer} />
          <label class={rowStyles.pmMuted}>
            Resolve{' '}
            <input
              aria-label="Position to resolve"
              {...numberField}
              max={state().doc.content.size}
              min="0"
              onInput={(event) => setRequested(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setRequested('')
              }}
              placeholder="pos"
              type="number"
              value={requested()}
            />
          </label>
        </div>
        <Show
          when={selection().empty}
          fallback={
            <>
              <PositionCard name="Anchor" {...actions} position={selection().$anchor} />
              <PositionCard name="Head" {...actions} position={selection().$head} />
            </>
          }
        >
          <PositionCard name="Cursor" {...actions} position={selection().$head} />
        </Show>
        <Show when={probe().position}>
          {(position) => (
            <PositionCard
              name="Position"
              onClear={() => setRequested('')}
              {...actions}
              position={position()}
            />
          )}
        </Show>
        <Show when={probe().error}>
          <p class={panelStyles.pmSectionNote} role="alert">
            {probe().error}
          </p>
        </Show>
      </div>
    </ResizableSplit>
  )
}
