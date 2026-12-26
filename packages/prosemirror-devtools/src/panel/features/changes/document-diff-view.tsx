import type { Node as ProseMirrorNode } from 'prosemirror-model'
import { createMemo, For, Show, type JSX } from 'solid-js'

import { Badge } from '../../ui/badge'
import * as ui from '../../ui/layout'
import { diffDocuments } from './document-diff'

import panelStyles from '../../panel.module.css'
import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'
import changeStyles from './changes.module.css'

const MARKERS = { same: ' ', add: '+', del: '−', fold: ' ' } as const

/** What a dispatch changed in the document, as a folded JSON diff. */
export function DocumentDiffView(props: {
  before: ProseMirrorNode
  after: ProseMirrorNode
}): JSX.Element {
  const diff = createMemo(() => diffDocuments(props.before, props.after))

  return (
    <section aria-label="Document changes" {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>Document changes</span>
        <Show when={diff().range}>
          {(range) => (
            <Badge tone="success">
              {range().from}–{range().oldTo} → {range().from}–{range().newTo}
            </Badge>
          )}
        </Show>
        <span class={surfaceStyles.pmSpacer} />
        <span class={rowStyles.pmMuted}>
          size {props.before.content.size} → {props.after.content.size}
        </span>
      </div>
      <Show
        when={diff().lines.length > 0}
        fallback={<p class={panelStyles.pmSectionNote}>The document is unchanged.</p>}
      >
        <div aria-label="Document diff" class={changeStyles.pmDiff} role="list">
          <For each={diff().lines}>
            {(line) => (
              <div
                class={changeStyles.pmDiffLine}
                data-kind={line.kind}
                role="listitem"
                style={{ '--pm-diff-depth': line.depth } as JSX.CSSProperties}
                title={line.full}
              >
                <span aria-hidden="true" class={changeStyles.pmDiffMarker}>
                  {MARKERS[line.kind]}
                </span>
                <span class={changeStyles.pmDiffText}>
                  <Show when={line.kind === 'add' || line.kind === 'del'}>
                    <span class={panelStyles.pmVisuallyHidden}>
                      {line.kind === 'add' ? 'added ' : 'removed '}
                    </span>
                  </Show>
                  <Show when={line.highlight} fallback={line.text}>
                    {(highlight) => (
                      <>
                        {line.text.slice(0, highlight()[0])}
                        <span class={changeStyles.pmDiffChange}>
                          {line.text.slice(highlight()[0], highlight()[1])}
                        </span>
                        {line.text.slice(highlight()[1])}
                      </>
                    )}
                  </Show>
                  <Show when={line.note}>
                    {(note) => <span class={changeStyles.pmDiffNote}> {note()}</span>}
                  </Show>
                </span>
              </div>
            )}
          </For>
          <Show when={diff().truncated}>
            <div class={changeStyles.pmDiffLine} data-kind="fold" role="listitem">
              <span aria-hidden="true" class={changeStyles.pmDiffMarker} />
              <span class={changeStyles.pmDiffText}>⋯ diff truncated</span>
            </div>
          </Show>
        </div>
      </Show>
    </section>
  )
}
