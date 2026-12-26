import type { Node as ProseMirrorNode } from 'prosemirror-model'
import { createMemo, createSignal, Show, type JSX } from 'solid-js'

import { inspectSchema } from '../../../core/serialize'
import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { JsonTree } from '../../json-tree'
import { useOptionalPanelInspection } from '../../panel-provider'
import { readInstanceState } from '../../store/instance-state'
import { Badge } from '../../ui/badge'
import { searchField } from '../../ui/controls'
import * as ui from '../../ui/layout'
import { ResizableSplit } from '../../ui/resizable-split'

import surfaceStyles from '../../ui/surfaces.module.css'

export interface SchemaViewProps {
  instance: RegisteredProseMirrorInstance
}

export function SchemaView(props: SchemaViewProps): JSX.Element {
  const state = createMemo(() => readInstanceState(props.instance))
  const editorSchema = createMemo(() => state().schema)
  const schema = createMemo(() => inspectSchema(editorSchema()))
  const inspection = useOptionalPanelInspection()
  const [requestedPosition, setRequestedPosition] = createSignal<{
    doc: ProseMirrorNode
    value: string
  }>()
  const positionText = createMemo(() => {
    const currentState = state()
    const requested = requestedPosition()
    const shared = inspection?.position()
    return requested?.doc === currentState.doc
      ? requested.value
      : String(shared?.doc === currentState.doc ? shared.pos : currentState.selection.head)
  })
  const context = createMemo(() => {
    const currentState = state()
    const position = Number(positionText())
    if (
      !positionText().trim() ||
      !Number.isInteger(position) ||
      position < 0 ||
      position > currentState.doc.content.size
    )
      return undefined
    const resolved = currentState.doc.resolve(position)
    const index = resolved.index()
    let validity = 'Valid document'
    try {
      currentState.doc.check()
    } catch (error) {
      validity = error instanceof Error ? error.message : String(error)
    }
    return {
      position,
      parent: resolved.parent.type.name,
      parentContentValid: resolved.parent.type.validContent(resolved.parent.content),
      documentValidity: validity,
      childIndex: index,
      insertionBoundary: resolved.textOffset === 0,
      nodeTypesAtChildBoundary: Object.values(currentState.schema.nodes)
        .filter((type) => resolved.parent.canReplaceWith(index, index, type))
        .map(({ name }) => name),
      allowedMarks: Object.values(currentState.schema.marks)
        .filter((type) => resolved.parent.type.allowsMarkType(type))
        .map(({ name }) => name),
      activeMarks: resolved.marks().map(({ type }) => type.name),
      contentExpression: resolved.parent.type.spec.content ?? ''
    }
  })

  return (
    <ResizableSplit label="Schema constraints width">
      <div {...ui.pane}>
        <section aria-label="Schema constraints at selected position">
          <Show when={inspection?.position() && inspection.position()?.doc !== state().doc}>
            <p role="status" {...ui.note}>
              The inspected position belongs to an earlier document. The current selection is shown.
              No position mapping was assumed.
            </p>
          </Show>
          <div {...ui.panelHeading}>
            <label>
              Position{' '}
              <input
                aria-label="Schema inspection position"
                {...searchField}
                type="number"
                min="0"
                max={state().doc.content.size}
                value={positionText()}
                onInput={(event) => {
                  setRequestedPosition({
                    doc: state().doc,
                    value: event.currentTarget.value
                  })
                  const pos = Number(event.currentTarget.value)
                  if (event.currentTarget.value.trim())
                    inspection?.selectPosition({
                      doc: state().doc,
                      pos,
                      isRoot: false
                    })
                }}
              />
            </label>
          </div>
          <Show
            when={context()}
            fallback={<p {...ui.warning}>Enter a whole position inside this document.</p>}
          >
            {(value) => <JsonTree value={value()} defaultExpandedDepth={2} />}
          </Show>
          <p {...ui.note}>
            Node insertion checks apply at the parent child boundary. They do not predict whether an
            application command succeeds. Allowed marks come from the parent node type.
          </p>
        </section>
      </div>
      <div {...ui.pane}>
        <div {...ui.group}>
          <div {...ui.sectionHeading}>
            <span {...ui.sectionTitle}>Nodes</span>
            <span class={surfaceStyles.pmSpacer} />
            <Badge tone="info">top: {schema().topNodeType}</Badge>
          </div>
          <JsonTree defaultExpandedDepth={1} value={schema().nodes} />
        </div>
        <div {...ui.group}>
          <div {...ui.sectionHeading}>
            <span {...ui.sectionTitle}>Marks</span>
          </div>
          <JsonTree defaultExpandedDepth={1} value={schema().marks} />
        </div>
      </div>
    </ResizableSplit>
  )
}
