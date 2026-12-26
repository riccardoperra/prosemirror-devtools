import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useRef, useState } from 'react'

import { roomUrl, soloUrl } from '../collab/config'
import { useCollab } from '../collab/context'
import { useDevtools } from '../devtools/context'
import {
  addLineItem,
  applyDiscountToAll,
  deleteRows,
  duplicateSelectedRows,
  insertField,
  insertPageBreak,
  moveSectionToNextPage,
  redo,
  selectAllLineItems,
  setStatus,
  undo
} from '../invoice/commands'
import { readMeta, rowsInRange } from '../invoice/document'
import { fieldKeys, fieldRegistry, type FieldKey } from '../invoice/fields'
import { isLocked, transitions, type InvoiceStatus } from '../invoice/model'
import { MoreMenu } from './MoreMenu'

const statusActions: Record<InvoiceStatus, string> = {
  sent: 'Send',
  paid: 'Mark paid',
  void: 'Void',
  draft: 'Back to draft'
}

const statusesUnderMore: readonly InvoiceStatus[] = ['void', 'draft']

export function Glyph({ children }: { children: string }) {
  return (
    <span className="glyph" aria-hidden="true">
      {children}
    </span>
  )
}

interface MenuItemOptions {
  readonly disabled?: boolean
  readonly danger?: boolean
  readonly action: () => unknown
}

interface MoreActionsProps {
  readonly editor: Editor
  readonly menuId: string
  readonly locked: boolean
  readonly selectedRows: number
  readonly backward: readonly InvoiceStatus[]
  readonly onOpenRecording: () => void
}

function MoreActions({
  editor,
  menuId,
  locked,
  selectedRows,
  backward,
  onOpenRecording
}: MoreActionsProps) {
  const devtools = useDevtools()
  const collab = useCollab()
  const rowsLabel = selectedRows > 1 ? 'rows' : 'row'
  const noEditableRows = locked || selectedRows === 0
  const item = (label: string, { disabled = false, danger = false, action }: MenuItemOptions) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      className={danger ? 'is-danger' : undefined}
      disabled={disabled}
      popoverTarget={menuId}
      popoverTargetAction="hide"
      onClick={() => action()}
    >
      {label}
    </button>
  )
  return (
    <>
      {item(`Duplicate ${rowsLabel}`, {
        disabled: noEditableRows,
        action: () => duplicateSelectedRows(editor)
      })}
      {item('Select all rows', { action: () => selectAllLineItems(editor) })}
      {item('10% off all rows', { disabled: locked, action: () => applyDiscountToAll(editor, 10) })}
      <hr />
      {item('Page break', { disabled: locked, action: () => insertPageBreak(editor) })}
      {item('Move section to next page', {
        disabled: locked,
        action: () => moveSectionToNextPage(editor)
      })}
      <hr />
      {backward.map((next) =>
        item(statusActions[next], {
          danger: next === 'void',
          action: () => setStatus(editor, next)
        })
      )}
      {item(`Delete ${rowsLabel}`, {
        disabled: noEditableRows,
        danger: true,
        action: () => deleteRows(editor)
      })}
      <hr />
      {collab
        ? item('Work alone (no collaboration)', {
            action: () => location.assign(soloUrl(location.href))
          })
        : item('Collaborate in two tabs', {
            action: () => location.assign(roomUrl(location.href))
          })}
      {devtools ? (
        <>
          <hr />
          {item('Export recording', { action: () => devtools.exportRecording() })}
          {item('Open recording…', { action: onOpenRecording })}
        </>
      ) : null}
    </>
  )
}

interface ToolbarProps {
  readonly editor: Editor
  readonly findOpen: boolean
  readonly onToggleFind: () => void
}

export function Toolbar({ editor, findOpen, onToggleFind }: ToolbarProps) {
  const [field, setField] = useState<FieldKey>('customer.name')
  const devtools = useDevtools()
  const recordingFile = useRef<HTMLInputElement>(null)
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { doc, selection } = current.state
      const status = readMeta(doc).status
      return {
        status,
        locked: isLocked(status),
        selectedRows: rowsInRange(doc, selection.from, selection.to).length,
        canUndo: current.can().undo(),
        canRedo: current.can().redo()
      }
    }
  })
  const { locked, selectedRows, status } = state
  const forward = transitions[status].filter((next) => !statusesUnderMore.includes(next))
  const backward = transitions[status].filter((next) => statusesUnderMore.includes(next))
  return (
    <div className="toolbar" role="toolbar" aria-label="Invoice actions">
      <div className="toolbar-group">
        <button
          type="button"
          className="icon-button"
          aria-label="Undo"
          title="Undo"
          disabled={!state.canUndo}
          onClick={() => undo(editor)}
        >
          <Glyph>↶</Glyph>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Redo"
          title="Redo"
          disabled={!state.canRedo}
          onClick={() => redo(editor)}
        >
          <Glyph>↷</Glyph>
        </button>
      </div>
      <div className="toolbar-group">
        <button type="button" disabled={locked} onClick={() => addLineItem(editor)}>
          <Glyph>+</Glyph>Add line item
        </button>
        <button type="button" aria-pressed={findOpen} onClick={onToggleFind}>
          <Glyph>⌕</Glyph>Find
        </button>
      </div>
      <div className="toolbar-group">
        <select
          aria-label="Merge field"
          value={field}
          disabled={locked}
          onChange={(event) => setField(event.target.value as FieldKey)}
        >
          {fieldKeys.map((key) => (
            <option key={key} value={key}>
              {fieldRegistry[key].label}
            </option>
          ))}
        </select>
        <button type="button" disabled={locked} onClick={() => insertField(editor, field)}>
          <Glyph>{'{}'}</Glyph>Insert field
        </button>
      </div>
      <div className="toolbar-group">
        <span className="status-badge" data-status={status}>
          {status}
        </span>
        {forward.map((next) => (
          <button
            key={next}
            type="button"
            className="primary-action"
            onClick={() => setStatus(editor, next)}
          >
            {statusActions[next]}
          </button>
        ))}
      </div>
      <div className="toolbar-group">
        <MoreMenu label="More">
          {(menuId) => (
            <MoreActions
              editor={editor}
              menuId={menuId}
              locked={locked}
              selectedRows={selectedRows}
              backward={backward}
              onOpenRecording={() => recordingFile.current?.click()}
            />
          )}
        </MoreMenu>
        {devtools ? (
          <input
            ref={recordingFile}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Recording file"
            onChange={() => {
              const input = recordingFile.current
              const file = input?.files?.[0]
              if (input) input.value = ''
              if (file) void devtools.openRecording(file)
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
