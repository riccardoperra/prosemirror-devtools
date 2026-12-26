import { createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import { compareSnapshots } from '../../../core/snapshots'
import type { RegisteredProseMirrorInstance } from '../../../core/types'
import { Badge } from '../../ui/badge'
import { action, deleteAction, iconAction, primaryAction, selectField } from '../../ui/controls'
import { EmptyState } from '../../ui/empty-state'
import { Icon } from '../../ui/icon'
import * as ui from '../../ui/layout'
import { SnapshotComparison } from './snapshot-comparison'
import { downloadSnapshot } from './snapshot-files'
import { useSnapshots } from './use-snapshots'

import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'

export interface SnapshotsViewProps {
  instance: RegisteredProseMirrorInstance
}

export function SnapshotsView(props: SnapshotsViewProps): JSX.Element {
  const {
    snapshots,
    error,
    save,
    importFile,
    preview,
    previewIsCurrent,
    previewRestore,
    confirmRestore,
    cancelRestore,
    remove
  } = useSnapshots(() => props.instance)
  let input: HTMLInputElement | undefined

  return (
    <div {...ui.workspace}>
      <div {...ui.panelHeading}>
        <span {...ui.sectionTitle}>Local snapshots</span>
        <Badge>{snapshots().length}</Badge>
        <span class={surfaceStyles.pmSpacer} />
        <input
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const input = event.currentTarget
            const file = input.files?.[0]
            if (file) void importFile(file)
            input.value = ''
          }}
          ref={(element) => {
            input = element
          }}
          type="file"
        />
        <button {...action} onClick={() => input?.click()} type="button">
          Import
        </button>
        <button {...primaryAction} onClick={save} type="button">
          Save current
        </button>
      </div>
      <Show when={error()}>
        {(message) => (
          <div role="alert" {...ui.warning}>
            {message()}
          </div>
        )}
      </Show>
      <Show
        when={snapshots().length > 0}
        fallback={
          <EmptyState>Save the current document to compare or restore it later.</EmptyState>
        }
      >
        <CompareCheckpoints snapshots={snapshots} />
        <Show when={preview()}>
          {(value) => (
            <section aria-label="Snapshot restore preview" {...ui.group}>
              <div {...ui.sectionHeading}>
                <span {...ui.sectionTitle}>Restore {value().snapshot.name}</span>
              </div>
              <p {...ui.note}>
                Target editor {value().target.label} ({value().target.id}). This dispatch replaces
                the document, root attributes, and saved selection. Plugin state, undo history, and
                providers are not replayed.
              </p>
              <Show when={!value().selectionRestored}>
                <p {...ui.warning}>
                  The saved selection is invalid for this document. The restore uses a selection
                  mapped by ProseMirror.
                </p>
              </Show>
              <Show when={!previewIsCurrent()}>
                <p role="status" {...ui.warning}>
                  The editor changed after this preview. Preview the snapshot again before
                  restoring.
                </p>
              </Show>
              <SnapshotComparison
                comparison={value().comparison}
                label="Current editor to checkpoint differences"
              />
              <div {...ui.panelHeading}>
                <button
                  type="button"
                  {...action}
                  disabled={!previewIsCurrent()}
                  onClick={confirmRestore}
                >
                  Restore to {value().target.label}
                </button>
                <button type="button" {...action} onClick={cancelRestore}>
                  Cancel restore
                </button>
              </div>
            </section>
          )}
        </Show>
        <div class={rowStyles.pmSnapshotGrid}>
          <For each={snapshots()}>
            {(snapshot) => (
              <article {...ui.snapshotCard}>
                <div {...ui.rowTitle}>{snapshot.name}</div>
                <div {...ui.metadata}>{new Date(snapshot.createdAt).toLocaleString()}</div>
                <div class={rowStyles.pmSnapshotActions}>
                  <button {...action} onClick={() => previewRestore(snapshot)} type="button">
                    Preview restore
                  </button>
                  <button
                    {...iconAction}
                    onClick={(event) =>
                      downloadSnapshot(snapshot, event.currentTarget.ownerDocument)
                    }
                    aria-label="Export JSON"
                    title="Export JSON"
                    type="button"
                  >
                    <Icon name="download" />
                  </button>
                  <span class={surfaceStyles.pmSpacer} />
                  <button
                    {...deleteAction}
                    onClick={() => remove(snapshot.id)}
                    aria-label="Delete snapshot"
                    title="Delete snapshot"
                    type="button"
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </article>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}

function CompareCheckpoints(props: {
  snapshots: ReturnType<typeof useSnapshots>['snapshots']
}): JSX.Element {
  const [beforeId, setBeforeId] = createSignal('')
  const [afterId, setAfterId] = createSignal('')
  const before = createMemo(() => props.snapshots().find(({ id }) => id === beforeId()))
  const after = createMemo(() => props.snapshots().find(({ id }) => id === afterId()))
  const comparison = createMemo(() => {
    const first = before()
    const second = after()
    return first && second ? compareSnapshots(first, second) : undefined
  })
  return (
    <>
      <div {...ui.panelHeading}>
        <span {...ui.sectionTitle}>Compare checkpoints</span>
        <For
          each={[
            { label: 'Checkpoint A', value: beforeId, select: setBeforeId },
            { label: 'Checkpoint B', value: afterId, select: setAfterId }
          ]}
        >
          {(field) => (
            <label>
              {field.label}{' '}
              <select
                aria-label={field.label}
                {...selectField}
                value={field.value()}
                onChange={(event) => field.select(event.currentTarget.value)}
              >
                <option value="">Choose checkpoint</option>
                <For each={props.snapshots()}>
                  {(snapshot) => <option value={snapshot.id}>{snapshot.name}</option>}
                </For>
              </select>
            </label>
          )}
        </For>
      </div>
      <Show when={comparison()}>
        {(value) => (
          <SnapshotComparison comparison={value()} label="Checkpoint A to B differences" />
        )}
      </Show>
    </>
  )
}
