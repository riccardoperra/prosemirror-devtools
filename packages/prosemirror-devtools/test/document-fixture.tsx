import { Schema } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { render } from 'solid-js/web'
import { afterEach } from 'vitest'

import { attachProseMirrorDevtools, createProseMirrorDevtoolsStore } from '../src/core'
import { ProseMirrorDevtoolsPanel } from '../src/panel/panel'
import { required } from './required'

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', toDOM: () => ['p', 0] },
    blockquote: { content: 'block+', group: 'block', toDOM: () => ['blockquote', 0] },
    hard_break: { inline: true, group: 'inline', toDOM: () => ['br'] },
    text: { group: 'inline' }
  },
  marks: {
    strong: { toDOM: () => ['strong', 0] },
    em: { toDOM: () => ['em', 0] }
  }
})

export function nestedMarksDoc() {
  const strong = schema.marks.strong.create()
  const em = schema.marks.em.create()
  return schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('This is '),
      schema.text('strong text with ', [strong]),
      schema.text('emphasis', [strong, em])
    ]),
    schema.node('paragraph', null, [schema.text('a'), schema.node('hard_break'), schema.text('b')])
  ])
}

export function mountPanel({
  doc = nestedMarksDoc(),
  ...source
}: { doc?: ReturnType<typeof nestedMarksDoc>; getState?: () => EditorState } = {}) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const view = new EditorView(mount, {
    state: EditorState.create({ schema, doc })
  })
  const store = createProseMirrorDevtoolsStore()
  const attachment = attachProseMirrorDevtools({
    id: 'editor',
    view,
    store,
    performanceMarks: false,
    ...source
  })
  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(
    () => <ProseMirrorDevtoolsPanel defaultPanel="state" store={store} />,
    container
  )
  const documentViewLabels = () =>
    Array.from(
      container.querySelectorAll<HTMLButtonElement>('[aria-label="Document view"] button'),
      (button) => button.textContent
    )
  const showView = (ariaLabel: string) =>
    required(container.querySelector<HTMLButtonElement>(`[aria-label="${ariaLabel}"]`)).click()

  cleanups.push(() => {
    dispose()
    attachment.detach()
    view.destroy()
  })

  return { container, view, documentViewLabels, showView }
}

export const cleanups: Array<() => void> = []

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  document.body.replaceChildren()
})
