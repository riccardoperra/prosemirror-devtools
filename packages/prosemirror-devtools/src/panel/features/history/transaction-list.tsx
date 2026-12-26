import { createMemo, createSignal, For, Show, type JSX } from 'solid-js'

import type { TransactionRecord } from '../../../core/types'
import { formatDateTime, formatMs, formatTime } from '../../formatters'
import { useOptionalPanelContext } from '../../panel-provider'
import { cx } from '../../styles'
import { Badge } from '../../ui/badge'
import { action } from '../../ui/controls'
import * as ui from '../../ui/layout'
import { readDispatchEffects } from '../dispatch/read-dispatch-effects'
import { TransactionBadges } from '../dispatch/transaction-badges'
import { DispatchHeadlineText } from './step-line'
import { summarizeDispatch } from './summarize-dispatch'

import rowStyles from '../../ui/rows.module.css'
import surfaceStyles from '../../ui/surfaces.module.css'
import historyStyles from './history.module.css'

const HISTORY_PAGE_SIZE = 200

export interface TransactionListProps {
  records: readonly TransactionRecord[]
  selectedId: number
  onSelect: (id: number) => void
  onClear: () => void
}

export function TransactionList(props: TransactionListProps): JSX.Element {
  const panel = useOptionalPanelContext()
  const [visibleCount, setVisibleCount] = createSignal(HISTORY_PAGE_SIZE)
  const newestFirst = createMemo(() =>
    props.records.slice(Math.max(0, props.records.length - visibleCount())).reverse()
  )
  const hiddenCount = createMemo(() => Math.max(0, props.records.length - newestFirst().length))
  const idColumnWidth = createMemo(() => `#${props.records.at(-1)?.id ?? 0}`.length)

  return (
    <div
      {...ui.historyList}
      style={{ '--pm-history-id-width': `${idColumnWidth()}ch` } as JSX.CSSProperties}
    >
      <div {...ui.panelHeading}>
        <span {...ui.sectionTitle}>Dispatches</span>
        <Badge>{props.records.length}</Badge>
        <span class={surfaceStyles.pmSpacer} />
        <button {...action} onClick={() => props.onClear()} type="button">
          Clear
        </button>
      </div>
      <ul class={rowStyles.pmList}>
        <For each={newestFirst()}>
          {(record) => {
            const headline = createMemo(() => summarizeDispatch(record))
            const effects = createMemo(() =>
              readDispatchEffects(record, panel?.dispatchPresenters()).filter(
                ({ effect }) => effect.listLabel
              )
            )
            return (
              <li>
                <button
                  aria-label={`Inspect dispatch #${record.id}`}
                  aria-description={[
                    headline().title,
                    ...effects().map(({ effect }) => `${effect.badge ?? ''} ${effect.listLabel}`)
                  ].join('. ')}
                  aria-pressed={props.selectedId === record.id}
                  class={cx(rowStyles.pmListRow, historyStyles.pmHistoryRow)}
                  onClick={() => props.onSelect(record.id)}
                  type="button"
                >
                  <span class={historyStyles.pmTransactionTime}>#{record.id}</span>
                  <span class={historyStyles.pmHistoryCopy}>
                    <span {...ui.rowTitle} title={headline().title}>
                      <DispatchHeadlineText headline={headline()} />
                    </span>
                    <span {...ui.metadata}>
                      <time
                        class={historyStyles.pmHistoryTimestamp}
                        dateTime={new Date(record.timestamp).toISOString()}
                        title={formatDateTime(record.timestamp)}
                      >
                        {formatTime(record.timestamp)}
                      </time>{' '}
                      · {formatMs(record.totalDuration)}
                    </span>
                  </span>
                  <span class={historyStyles.pmHistoryBadges}>
                    <TransactionBadges record={record} />
                  </span>
                  <Show when={effects().length > 0}>
                    <span class={historyStyles.pmHistoryEffects}>
                      <For each={effects()}>
                        {({ effect }) => (
                          <span>
                            <Show when={effect.badge}>
                              {(badge) => <Badge tone="info">{badge()}</Badge>}
                            </Show>{' '}
                            {effect.listLabel}
                          </span>
                        )}
                      </For>
                    </span>
                  </Show>
                </button>
              </li>
            )
          }}
        </For>
        <Show when={hiddenCount() > 0}>
          <li>
            <button
              class={rowStyles.pmListRow}
              onClick={() => setVisibleCount((count) => count + HISTORY_PAGE_SIZE)}
              type="button"
            >
              <span class={rowStyles.pmRowMain}>
                <span {...ui.rowTitle}>Show older dispatches</span>
                <span {...ui.metadata}>{hiddenCount()} not rendered</span>
              </span>
            </button>
          </li>
        </Show>
      </ul>
    </div>
  )
}
