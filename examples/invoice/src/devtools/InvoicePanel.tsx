import { islandStyleProps } from '@codeui/styles/island'
import type { DevtoolsExtensionContext } from 'prosemirror-inspector'
import { createReactDevtoolsExtension } from 'prosemirror-inspector/react'
import { NodeSelection, TextSelection, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { useMemo, useSyncExternalStore, type ReactNode } from 'react'

import { peerRange } from '../collab/presence'
import type { CollabPeer, CollabSession } from '../collab/session'
import { revealSelection } from '../invoice/commands'
import { formatMoney, type Cents } from '../invoice/model'
import { readInvoiceDebugState, type InvoiceDebugState } from './debug-state'
import { domainEventLog, sessionId, type DomainEventEntry } from './session'

import './invoice-panel.css'

function formatTime(at: number): string {
  const time = new Date(at)
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')
  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}.${pad(time.getMilliseconds(), 3)}`
}

const { class: columnClass, ...column } = islandStyleProps({
  variant: 'main',
  class: 'invoice-panel-column'
})
const { class: groupClass, ...group } = islandStyleProps({
  variant: 'default',
  class: 'invoice-panel-section'
})

function Section({
  title,
  meta,
  children
}: {
  title: string
  meta?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={groupClass} {...group} aria-label={title}>
      <header>
        <h3>{title}</h3>
        {meta ? <span>{meta}</span> : null}
      </header>
      {children}
    </section>
  )
}

function DocumentSection({ document }: { document: InvoiceDebugState['document'] }) {
  const money = (amount: Cents) => formatMoney(amount, document.currency)
  const facts: readonly (readonly [string, ReactNode])[] = [
    [
      'Status',
      <span key="status" className="invoice-panel-status" data-status={document.status}>
        {document.status}
      </span>
    ],
    ['Next', document.next.length ? document.next.join(', ') : 'none (terminal)'],
    ['Editable', document.editable ? 'yes' : 'no'],
    ['Pages', document.pages],
    ['Rows', document.rows],
    ['Net', money(document.totals.net)],
    ...document.totals.vatByRate.map(
      (bucket) => [`VAT ${bucket.rate}%`, money(bucket.tax)] as const
    ),
    ['Gross', <strong key="gross">{money(document.totals.gross)}</strong>]
  ]
  return (
    <Section title="Document">
      <dl className="invoice-panel-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

function CommentsSection({
  comments,
  view
}: {
  comments: InvoiceDebugState['comments']
  view: EditorView
}) {
  return (
    <Section title="Comments" meta={comments.length}>
      {comments.length === 0 ? (
        <p className="invoice-panel-empty">No comment marks in the document.</p>
      ) : (
        <ul className="invoice-panel-list">
          {comments.map((comment) => (
            <li key={comment.id}>
              <button
                type="button"
                aria-label={`Select comment by ${comment.author}`}
                onClick={() =>
                  revealSelection(
                    view,
                    (doc) => TextSelection.create(doc, comment.from, comment.to),
                    {
                      kind: 'text',
                      from: comment.from,
                      to: comment.to
                    }
                  )
                }
              >
                <span className="invoice-panel-row-title">
                  <strong>{comment.author}</strong>
                  <span data-tone={comment.resolved ? 'success' : 'warning'}>
                    {comment.resolved ? 'resolved' : 'open'}
                  </span>
                </span>
                <span className="invoice-panel-quote">{comment.quote}</span>
                <code>
                  {comment.id} · {comment.from}–{comment.to}
                </code>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function ValidationSection({
  validation,
  view
}: {
  validation: InvoiceDebugState['validation']
  view: EditorView
}) {
  return (
    <Section
      title="Validation"
      meta={`${validation.invalidRows} invalid · ${validation.delayMs ? `${validation.delayMs} ms delay` : 'no delay'}`}
    >
      {validation.groups.length === 0 ? (
        <p className="invoice-panel-empty">Every row passes.</p>
      ) : (
        validation.groups.map((group) => (
          <div key={group.code} className="invoice-panel-group">
            <p>
              <code>{group.code}</code> {group.message}
            </p>
            <ul className="invoice-panel-chips">
              {group.rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-label={`Select row ${row.id}`}
                    onClick={() => {
                      const node = view.state.doc.nodeAt(row.pos)
                      if (!node) return
                      revealSelection(view, (doc) => NodeSelection.create(doc, row.pos), {
                        kind: 'node',
                        from: row.pos,
                        to: row.pos + node.nodeSize
                      })
                    }}
                  >
                    {row.id} @ {row.pos}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </Section>
  )
}

function eventDetail(event: DomainEventEntry): string {
  if (event.durationMs !== undefined) return `${event.durationMs.toFixed(2)} ms`
  return event.data === undefined ? '' : JSON.stringify(event.data)
}

function EventsSection({ events }: { events: readonly DomainEventEntry[] }) {
  return (
    <Section title="Domain events" meta={`last ${events.length}`}>
      {events.length === 0 ? (
        <p className="invoice-panel-empty">Edit the invoice or run a scenario.</p>
      ) : (
        <ol className="invoice-panel-events">
          {[...events].reverse().map((event) => (
            <li key={event.id} data-tone={event.tone}>
              <time>{formatTime(event.at)}</time>
              <span className="invoice-panel-event-label">
                {event.label}
                <small>
                  {event.kind} · {event.category}
                </small>
              </span>
              <code>{eventDetail(event)}</code>
            </li>
          ))}
        </ol>
      )}
    </Section>
  )
}

function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

function cursorText(state: EditorState, peer: CollabPeer): string {
  const range = peerRange(state, peer)
  if (!range) return 'no cursor'
  const at = range.anchor === range.head ? `caret ${range.head}` : `${range.anchor} → ${range.head}`
  return peer.self || peer.cursor?.focused ? at : `${at} · away`
}

function CollaborationSection({
  collab,
  editorState
}: {
  collab: CollabSession
  editorState: EditorState
}) {
  const snapshot = useSyncExternalStore(collab.subscribe, collab.getSnapshot)
  const facts: readonly (readonly [string, ReactNode])[] = [
    ['Room', <code key="room">{snapshot.room}</code>],
    ['Transport', 'BroadcastChannel, this browser only'],
    ['Last sync', snapshot.lastSyncAt ? formatTime(snapshot.lastSyncAt) : 'no remote change yet'],
    ['Sent', formatBytes(snapshot.bytesSent)],
    ['Received', formatBytes(snapshot.bytesReceived)]
  ]
  return (
    <Section title="Collaboration" meta={`${snapshot.peers.length} online`}>
      <ul className="invoice-panel-peers" aria-label="Connected users">
        {snapshot.peers.map((peer) => (
          <li key={peer.clientId}>
            <span className="invoice-panel-peer-dot" style={{ background: peer.color }} />
            <span className="invoice-panel-peer-name">
              {peer.name}
              <small data-tone={peer.self ? 'success' : undefined}>
                {peer.self ? 'local' : 'remote'}
              </small>
            </span>
            <code title={`Yjs client ${peer.clientId}`}>{cursorText(editorState, peer)}</code>
          </li>
        ))}
      </ul>
      <dl className="invoice-panel-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

export function InvoicePanel({
  context,
  collab
}: {
  context: DevtoolsExtensionContext
  collab: CollabSession | null
}) {
  const instance = context.data.instance(sessionId)
  const view = useSyncExternalStore(instance.subscribe, () => instance()?.view)
  const editorState = useSyncExternalStore(instance.subscribe, () => instance()?.view.state)
  const events = useSyncExternalStore(domainEventLog.subscribe, domainEventLog.get)
  const debug = useMemo(
    () => (editorState ? readInvoiceDebugState(editorState, events) : null),
    [editorState, events]
  )
  if (!view || !editorState || !debug) {
    return <p className="invoice-panel-empty">The invoice editor is not registered.</p>
  }
  return (
    <div className="invoice-panel" data-theme={context.host.theme}>
      <div className={columnClass} {...column}>
        {collab ? <CollaborationSection collab={collab} editorState={editorState} /> : null}
        <DocumentSection document={debug.document} />
        <Section title="Find" meta={debug.find.query ? `“${debug.find.query}”` : 'idle'}>
          <p className="invoice-panel-empty">
            {debug.find.query
              ? `${debug.find.matches} matches decorated`
              : 'No query. Use Find in the toolbar.'}
          </p>
        </Section>
      </div>
      <div className={columnClass} {...column}>
        <CommentsSection comments={debug.comments} view={view} />
        <ValidationSection validation={debug.validation} view={view} />
      </div>
      <div className={columnClass} {...column}>
        <EventsSection events={debug.events} />
      </div>
    </div>
  )
}

export const createInvoiceDevtoolsExtension = (collab: CollabSession | null) =>
  createReactDevtoolsExtension({
    id: 'invoice-workbench',
    panels: [
      {
        id: 'invoice',
        title: 'Invoice',
        order: 40,
        requiresInstance: true,
        render: (context) => <InvoicePanel context={context} collab={collab} />
      }
    ]
  })
