import type { Mark, Node as ProseMirrorNode, ResolvedPos } from 'prosemirror-model'
import { createMemo, Show, For, type JSX } from 'solid-js'

import { Badge } from '../../ui/badge'
import { inlineAction } from '../../ui/controls'
import { Field, fields } from '../../ui/field'
import * as ui from '../../ui/layout'
import { nodeColor } from '../state/document-boxes'
import { previewText } from '../state/document-tree'
import { describePosition, type PositionNodeRef, type PositionPlace } from './position'

import fieldStyles from '../../ui/field.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'
import documentStyles from '../state/document.module.css'

const placeLabel: Record<PositionPlace, string> = {
  empty: 'in an empty node',
  start: 'at start',
  end: 'at end',
  inside: 'inside'
}

function None(): JSX.Element {
  return <span class={rowStyles.pmMuted}>none</span>
}

export function MarkList(props: { marks: readonly Mark[] }): JSX.Element {
  return (
    <Show when={props.marks.length > 0} fallback={<None />}>
      <For each={props.marks}>
        {(mark) => (
          <span
            class={documentStyles.pmDocBoxMark}
            title={Object.keys(mark.attrs).length ? JSON.stringify(mark.attrs) : undefined}
          >
            {mark.type.name}
          </span>
        )}
      </For>
    </Show>
  )
}

export function NodeChipContent(props: {
  node: ProseMirrorNode
  range?: readonly [number, number] | undefined
}): JSX.Element {
  return (
    <>
      <Show
        when={props.node.isText}
        fallback={<span class={documentStyles.pmNodeName}>{props.node.type.name}</span>}
      >
        <span class={documentStyles.pmDocBoxText}>{previewText(props.node.text ?? '')}</span>
      </Show>
      <For each={props.node.marks}>
        {(mark) => <span class={documentStyles.pmDocBoxMark}>{mark.type.name}</span>}
      </For>
      <Show when={props.range}>
        {(range) => (
          <span class={documentStyles.pmNodeRange}>
            {range()[0]}–{range()[1]}
          </span>
        )}
      </Show>
    </>
  )
}

/** A node chip, styled like the Boxes view. Clicking it inspects the node in the State view. */
export function NodeRef(props: {
  value: PositionNodeRef | null
  onInspect?: ((ref: PositionNodeRef) => void) | undefined
  showRange?: boolean
}): JSX.Element {
  const range = (ref: PositionNodeRef) =>
    props.showRange === false ? undefined : ([ref.from, ref.to] as const)
  return (
    <Show when={props.value} fallback={<None />}>
      {(ref) => (
        <span
          class={documentStyles.pmDocBoxChip}
          data-node-type={ref().node.type.name}
          style={{ '--pm-node-color': nodeColor(ref().node.type.name) } as JSX.CSSProperties}
        >
          <Show
            when={props.onInspect}
            fallback={
              <span class={documentStyles.pmDocBoxChipMain}>
                <NodeChipContent node={ref().node} range={range(ref())} />
              </span>
            }
          >
            {(inspect) => (
              <button
                class={documentStyles.pmDocBoxChipMain}
                onClick={() => inspect()(ref())}
                title="Inspect this node in the document"
                type="button"
              >
                <NodeChipContent node={ref().node} range={range(ref())} />
              </button>
            )}
          </Show>
        </span>
      )}
    </Show>
  )
}

export function PositionCard(props: {
  name: string
  position: ResolvedPos
  onInspect?: ((ref: PositionNodeRef) => void) | undefined
  onSchema?: ((pos: number) => void) | undefined
  onClear?: () => void
}): JSX.Element {
  const info = createMemo(() => describePosition(props.position))
  const parent = (): PositionNodeRef => info().parent
  const offset = (): string =>
    info().textOffset > 0
      ? `${info().parentOffset} · ${info().textOffset} into the text`
      : String(info().parentOffset)

  return (
    <section aria-label={`${props.name} position`} {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>{props.name}</span>
        <Badge tone="info">pos {info().pos}</Badge>
        <span class={surfaceStyles.pmSpacer} />
        <Show when={props.onInspect}>
          {(inspect) => (
            <button
              aria-label={`Inspect ${props.name.toLowerCase()} in document`}
              {...inlineAction}
              onClick={() => inspect()(parent())}
              type="button"
            >
              Inspect
            </button>
          )}
        </Show>
        <Show when={props.onSchema}>
          {(schema) => (
            <button
              aria-label={`Show schema at ${props.name.toLowerCase()}`}
              {...inlineAction}
              onClick={() => schema()(info().pos)}
              type="button"
            >
              Schema
            </button>
          )}
        </Show>
        <Show when={props.onClear}>
          {(clear) => (
            <button {...inlineAction} onClick={() => clear()()} type="button">
              Clear
            </button>
          )}
        </Show>
      </div>
      <dl {...fields}>
        <Field label="path">
          <span class={fieldStyles.pmPath}>
            <For each={info().path}>
              {(ref, index) => (
                <span>
                  <Show when={index() > 0}>
                    <span aria-hidden="true" class={fieldStyles.pmPathSeparator}>
                      ›
                    </span>
                  </Show>
                  <NodeRef onInspect={props.onInspect} showRange={false} value={ref} />
                </span>
              )}
            </For>
          </span>
        </Field>
        <Field label="parent">
          <NodeRef onInspect={props.onInspect} value={parent()} />
          <span class={rowStyles.pmMuted}>
            depth {info().depth} · {placeLabel[info().place]}
          </span>
        </Field>
        <Field label="offset">{offset()}</Field>
        <Field label="before">
          <NodeRef onInspect={props.onInspect} value={info().nodeBefore} />
        </Field>
        <Field label="after">
          <NodeRef onInspect={props.onInspect} value={info().nodeAfter} />
        </Field>
        <Field label="marks">
          <MarkList marks={info().marks} />
        </Field>
      </dl>
    </section>
  )
}
