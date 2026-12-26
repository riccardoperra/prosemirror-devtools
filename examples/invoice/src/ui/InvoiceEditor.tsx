import type { AnyExtension, Editor, Extensions } from '@tiptap/core'
import { EditorContent, useEditor, useEditorState, type UseEditorOptions } from '@tiptap/react'
import { resumeTiptapDevtools, suspendTiptapDevtools } from 'prosemirror-inspector/tiptap'
import { useEffect, useState } from 'react'

import { useCollab } from '../collab/context'
import type { CollabSession } from '../collab/session'
import { devtoolsEnabled } from '../env'
import { findQuery } from '../invoice/commands'
import { readMeta } from '../invoice/document'
import { createInvoiceExtensions } from '../invoice/extensions'
import { initialInvoice } from '../invoice/fixture'
import { InvoiceViewContext } from '../invoice/view-context'
import { CommentsSidebar } from './CommentsSidebar'
import { FindBar } from './FindBar'
import { InvoiceBubbleMenu } from './InvoiceBubbleMenu'
import { PresenceBar } from './PresenceBar'
import { ScenariosPanel } from './ScenariosPanel'
import { Toolbar } from './Toolbar'

const clearOfStickyTopBar = { top: 80, bottom: 24, left: 0, right: 0 }

function createExtensions(collab: CollabSession | null, devtools: AnyExtension | null): Extensions {
  const extensions: Extensions = [...createInvoiceExtensions({ history: !collab })]
  if (collab) extensions.push(...collab.extensions)
  if (devtools) extensions.push(devtools)
  return extensions
}

/** The devtools extension arrives from the lazily loaded shell, so production never bundles it. */
export function InvoiceEditor({ devtools }: { devtools: AnyExtension | null }) {
  const collab = useCollab()
  const [extensions] = useState(() => createExtensions(collab, devtools))
  const [content] = useState(() => collab?.readEditorContent() ?? initialInvoice)
  const options: UseEditorOptions = {
    extensions,
    content,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    enableExtensionDispatchTransaction: true,
    editorProps: {
      scrollMargin: clearOfStickyTopBar,
      scrollThreshold: clearOfStickyTopBar,
      attributes: {
        'aria-label': 'Invoice editor',
        'aria-multiline': 'true',
        role: 'textbox',
        class: 'invoice-document'
      }
    }
  }
  const editor = useEditor(options)
  useEffect(() => {
    if (!editor || !devtools) return
    resumeTiptapDevtools(editor)
    return () => suspendTiptapDevtools(editor)
  }, [editor, devtools])
  return editor ? <InvoiceWorkspace editor={editor} /> : <p className="loading">Loading invoice…</p>
}

function InvoiceWorkspace({ editor }: { editor: Editor }) {
  const collab = useCollab()
  const [findOpen, setFindOpen] = useState(false)
  const view = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      editable: current.isEditable,
      currency: readMeta(current.state.doc).currency
    })
  })
  const closeFind = () => {
    findQuery(editor, '')
    setFindOpen(false)
  }
  return (
    <InvoiceViewContext.Provider value={view}>
      <header className="topbar">
        <h1>Invoice workbench</h1>
        <Toolbar
          editor={editor}
          findOpen={findOpen}
          onToggleFind={() => (findOpen ? closeFind() : setFindOpen(true))}
        />
        {collab ? (
          <PresenceBar editor={editor} collab={collab} />
        ) : (
          <p className="topbar-note">
            {devtoolsEnabled
              ? '⌘⇧D outside the editor opens the inspector'
              : 'Diagnostics are off in production'}
          </p>
        )}
        {findOpen ? <FindBar editor={editor} onClose={closeFind} /> : null}
      </header>
      <div className="workspace">
        <ScenariosPanel editor={editor} />
        <article className="document">
          <EditorContent editor={editor} />
        </article>
        <CommentsSidebar editor={editor} />
      </div>
      <InvoiceBubbleMenu editor={editor} />
    </InvoiceViewContext.Provider>
  )
}
