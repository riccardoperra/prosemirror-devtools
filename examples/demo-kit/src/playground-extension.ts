import type {
  DevtoolsExtension,
  DevtoolsExtensionContext,
  RegisteredProseMirrorInstance
} from 'prosemirror-inspector'
import { AllSelection } from 'prosemirror-state'

import { elementBuilder, type ElementBuilder } from './dom'

type PanelSummary = {
  readonly connected: boolean
  readonly editor: string
  readonly editorDetail: string
  readonly words: number
  readonly characters: number
  readonly selection: string
  readonly selectionType: string
  readonly retained: number
  readonly observed: string
  readonly positions: string
}

function summarize(
  instance: RegisteredProseMirrorInstance | undefined,
  registered: number
): PanelSummary {
  if (!instance) {
    return {
      connected: false,
      editor: 'None',
      editorDetail: `${registered} registered`,
      words: 0,
      characters: 0,
      selection: 'No active editor',
      selectionType: '—',
      retained: 0,
      observed: 'unbounded',
      positions: 'state —'
    }
  }
  const { doc, selection } = instance.view.state
  const text = doc.textBetween(0, doc.content.size, ' ').trim()
  return {
    connected: true,
    editor: instance.label,
    editorDetail: instance.id,
    words: text.length === 0 ? 0 : text.split(/\s+/u).length,
    characters: text.length,
    selection:
      selection.from === selection.to
        ? `Cursor at ${selection.from}`
        : `${selection.from}–${selection.to}`,
    selectionType: selection.constructor.name,
    retained: instance.transactions.length,
    observed: `${instance.dispatchCount} observed`,
    positions: `${doc.content.size} positions`
  }
}

function renderPanel(
  h: ElementBuilder,
  {
    framework,
    context,
    latest
  }: { framework: string; context: DevtoolsExtensionContext; latest: string }
): HTMLElement {
  const { host } = context
  const instances = context.data.instanceDescriptors()
  const summary = summarize(context.data.activeInstance(), instances.length)
  const action = (name: string, label: string) =>
    h('button', { 'data-action': name, disabled: !summary.connected }, label)
  const metric = (label: string, value: string, detail: string) =>
    h('div', {}, h('span', {}, label), h('strong', {}, value), h('small', {}, detail))
  const label = (title: string, detail: string) =>
    h(
      'span',
      { class: 'playground-extension-row-label' },
      h('strong', {}, title),
      h('small', {}, detail)
    )
  const hostValue = (term: string, value: string) =>
    h('div', {}, h('dt', {}, term), h('dd', {}, value))
  return h(
    'section',
    { class: 'playground-extension', 'data-density': host.density, 'data-theme': host.theme },
    h(
      'header',
      { class: 'playground-extension-command-bar' },
      h(
        'div',
        { class: 'playground-extension-identity' },
        h(
          'span',
          { class: 'playground-extension-status', 'data-connected': String(summary.connected) },
          h('span'),
          summary.connected ? 'Live' : 'Offline'
        ),
        h(
          'span',
          { class: 'playground-extension-identity-copy' },
          h('small', {}, `${framework} extension`),
          h('strong', {}, 'Editor bridge')
        )
      ),
      h(
        'div',
        { class: 'playground-extension-actions', role: 'toolbar' },
        action('focus', 'Focus'),
        action('select', 'Select all'),
        action('history', 'History'),
        h(
          'button',
          { 'data-action': 'clear', 'data-tone': 'danger', disabled: summary.retained === 0 },
          'Clear'
        )
      )
    ),
    h(
      'div',
      { class: 'playground-extension-metrics' },
      metric('Editor', summary.editor, summary.editorDetail),
      metric('Doc', `${summary.words} words`, `${summary.characters} chars`),
      metric('Selection', summary.selection, summary.selectionType),
      metric('History', `${summary.retained} retained`, summary.observed)
    ),
    h(
      'div',
      { class: 'playground-extension-rows' },
      h(
        'div',
        { class: 'playground-extension-row' },
        label('Dispatch stream', 'subscribeDispatch'),
        h(
          'span',
          { class: 'playground-extension-row-value' },
          h('strong', {}, latest),
          h('small', {}, 'Edit the document to inspect live transaction data.')
        ),
        h('code', {}, summary.positions)
      ),
      h(
        'div',
        { class: 'playground-extension-row' },
        label('Host context', 'framework-neutral'),
        h(
          'dl',
          { class: 'playground-extension-host-values' },
          hostValue('Theme', host.theme),
          hostValue('Density', host.density),
          hostValue('Panel', host.activePanelId),
          hostValue('Editors', String(instances.length))
        ),
        h('code', {}, host.signal.aborted ? 'disposed' : 'mounted')
      )
    )
  )
}

function runAction(action: string | undefined, context: DevtoolsExtensionContext): void {
  const instance = context.data.activeInstance()
  if (action === 'focus') instance?.view.focus()
  if (action === 'select' && instance) {
    instance.view.dispatch(
      instance.view.state.tr.setSelection(new AllSelection(instance.view.state.doc))
    )
    instance.view.focus()
  }
  if (action === 'history') context.host.selectPanel('history')
  if (action === 'clear' && instance) context.actions.clearTransactions(instance.id)
}

export function createPlaygroundExtension(framework: string): DevtoolsExtension {
  return {
    id: `${framework.toLowerCase()}-playground-example`,
    panels: [
      {
        id: 'playground-integration',
        title: 'Integration',
        order: 60,
        requiresInstance: false,
        mount(container, context) {
          const h = elementBuilder(container.ownerDocument)
          let latest = 'Waiting for a batch'
          const render = () =>
            container.replaceChildren(renderPanel(h, { framework, context, latest }))
          const unsubscribeActive = context.data.activeInstance.subscribe(render)
          const unsubscribeInstances = context.data.instanceDescriptors.subscribe(render)
          const unsubscribeDispatch = context.data.subscribeDispatch((events) => {
            const activeId = context.data.activeInstance()?.id
            const event = [...events].reverse().find((item) => item.instanceId === activeId)
            if (event)
              latest = `#${event.record.id} · ${event.record.stepCount} steps · ${event.record.totalDuration.toFixed(2)} ms`
            render()
          })
          const onClick = (event: Event) => {
            const target = event.target instanceof Element ? event.target : null
            runAction(target?.closest<HTMLButtonElement>('[data-action]')?.dataset.action, context)
          }
          container.addEventListener('click', onClick)
          render()
          return () => {
            unsubscribeActive()
            unsubscribeInstances()
            unsubscribeDispatch()
            container.removeEventListener('click', onClick)
          }
        }
      }
    ]
  }
}
