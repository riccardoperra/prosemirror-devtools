import { mountComparisonControls } from '@prosemirror-devtools/demo-kit/comparison-ui'
import { mountRecordingControls } from '@prosemirror-devtools/demo-kit/recording-ui'
import {
  installProseMirrorChromeBridge,
  installProseMirrorWebMCPBridge
} from 'prosemirror-inspector/agent'
import {
  createProseMirrorDevtoolsStore,
  createProseMirrorInspectionClient
} from 'prosemirror-inspector/core'
import { mountProseMirrorDevtools } from 'prosemirror-inspector/standalone'

import 'prosemirror-view/style/prosemirror.css'
import 'prosemirror-inspector/styles.css'
import './style.css'

import { devtoolsEnabled } from './env'
import { mountOfficial } from './official'
import { textImpactExtension } from './text-impact'
import { commands, peers, type CollaborationFixture, type Peer } from './types'
import { mountYjs } from './yjs'

const app = document.querySelector<HTMLDivElement>('#app')
if (!app) throw new Error('Missing application container')
function element<T extends HTMLElement>(selector: string, type: { new (): T }): T {
  const found = app?.querySelector(selector)
  if (!(found instanceof type)) throw new Error(`Missing ${selector}`)
  return found
}
const system = element('#system', HTMLSelectElement)
const excludedSample = element('#sample-excluded', HTMLButtonElement)
const profile = element('#profile', HTMLSelectElement)
const hold = element('#hold', HTMLInputElement)
const delay = element('#delay', HTMLInputElement)
const status = element('#status', HTMLOutputElement)
const sampleDetails = element('#sample-details', HTMLDetailsElement)
const samples = element('#samples', HTMLPreElement)
const coverage = element('#coverage', HTMLParagraphElement)
element('.demo-guide', HTMLDetailsElement).hidden = !devtoolsEnabled
sampleDetails.hidden = !devtoolsEnabled
const containers = {
  A: element('#editor-A', HTMLDivElement),
  B: element('#editor-B', HTMLDivElement)
}
const store = createProseMirrorDevtoolsStore()
const client = createProseMirrorInspectionClient({ store })
const disposeBridge = devtoolsEnabled ? installProseMirrorChromeBridge(client) : null
const disposeWebMCP = devtoolsEnabled ? await installProseMirrorWebMCPBridge(client) : null
const panel = devtoolsEnabled
  ? mountProseMirrorDevtools(element('#inspector', HTMLDivElement), {
      store,
      theme: 'light',
      defaultPanel: 'history',
      extensions: [textImpactExtension]
    })
  : null
if (!panel) {
  element('#inspector', HTMLDivElement).hidden = true
  element('#profile-control', HTMLLabelElement).hidden = true
  for (const peer of peers) element(`#pause-${peer}`, HTMLButtonElement).hidden = true
}
let fixture: CollaborationFixture | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let active = true
let flushing = false
let renderQueued = false
let lastError: string | null = null
const paused: Record<Peer, boolean> = { A: false, B: false }

function render(): void {
  if (!active || !fixture) return
  status.textContent = lastError ?? fixture.status()
  if (sampleDetails.open) {
    const id = fixture.inspectorId
    samples.textContent = JSON.stringify(
      client.listEditors().map((editor) => ({
        target: editor.target,
        capture: editor.capture,
        contribution: client.query({
          target: editor.target,
          query: { kind: 'contribution', id }
        })
      })),
      null,
      2
    )
  }
  for (const peer of peers) {
    const button = element(`#pause-${peer}`, HTMLButtonElement)
    button.textContent = `${paused[peer] ? 'Resume' : 'Pause'} capture ${peer}`
    button.setAttribute('aria-pressed', String(paused[peer]))
  }
}
function changed(): void {
  if (renderQueued) return
  renderQueued = true
  queueMicrotask(() => {
    renderQueued = false
    render()
  })
}
function deliver(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  flushing = true
  try {
    fixture?.flush()
    lastError = null
  } catch (error) {
    lastError = error instanceof Error ? error.message : 'Delivery failed.'
  } finally {
    flushing = false
    changed()
  }
}
function queued(): void {
  if (!active || flushing || hold.checked || timer !== null) return
  const milliseconds = Number(delay.value)
  timer = setTimeout(
    deliver,
    Number.isFinite(milliseconds) ? Math.max(0, Math.min(5000, milliseconds)) : 250
  )
}
function coverageText(): string {
  if (!devtoolsEnabled) return 'Diagnostics are disabled in this production build.'
  if (profile.value === 'attach')
    return 'Attach only captures editor state, dispatches and provider samples. Instrument before state to see plugin callbacks and rendering observations.'
  if (system.value === 'yjs')
    return 'Yjs undo stack values can settle after dispatch. Open the current provider samples for the final counts.'
  return 'The official collab plugin reports confirmed versions and pending steps.'
}
function reset(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
  fixture?.dispose()
  for (const peer of peers) {
    containers[peer].replaceChildren()
    paused[peer] = false
  }
  lastError = null
  const options = {
    containers,
    store,
    changed,
    queued,
    instrumentPlugins: profile.value === 'instrumented'
  }
  fixture = system.value === 'yjs' ? mountYjs(options) : mountOfficial(options)
  excludedSample.hidden = !devtoolsEnabled || system.value !== 'official'
  coverage.textContent = coverageText()
  render()
}
const handlers = [
  [element('#deliver', HTMLButtonElement), deliver],
  [element('#reset', HTMLButtonElement), reset],
  [excludedSample, () => fixture?.runCommand('A', 'sampleExcluded')],
  ...peers.flatMap((peer): [HTMLButtonElement, () => void][] => [
    ...commands.map((command): [HTMLButtonElement, () => void] => [
      element(`#${command}-${peer}`, HTMLButtonElement),
      () => fixture?.runCommand(peer, command)
    ]),
    [
      element(`#pause-${peer}`, HTMLButtonElement),
      () => {
        paused[peer] = !paused[peer]
        fixture?.setPaused(peer, paused[peer])
        changed()
      }
    ]
  ])
] satisfies [HTMLButtonElement, () => void][]
for (const [button, listener] of handlers) button.addEventListener('click', listener)
function holdChanged(): void {
  if (hold.checked && timer !== null) {
    clearTimeout(timer)
    timer = null
  }
  if (!hold.checked) queued()
}
system.addEventListener('change', reset)
profile.addEventListener('change', reset)
sampleDetails.addEventListener('toggle', render)
hold.addEventListener('change', holdChanged)
const unsubscribe = store.subscribe(changed)
reset()
const actions = element('#demo-actions', HTMLDivElement)
const disposeComparison = devtoolsEnabled
  ? mountComparisonControls({ container: actions, store })
  : null
const disposeRecordings = devtoolsEnabled
  ? mountRecordingControls({ container: actions, client })
  : null
function dispose(): void {
  if (!active) return
  active = false
  window.removeEventListener('pagehide', dispose)
  if (timer !== null) clearTimeout(timer)
  for (const [button, listener] of handlers) button.removeEventListener('click', listener)
  system.removeEventListener('change', reset)
  profile.removeEventListener('change', reset)
  sampleDetails.removeEventListener('toggle', render)
  hold.removeEventListener('change', holdChanged)
  unsubscribe()
  disposeRecordings?.()
  disposeComparison?.()
  fixture?.dispose()
  panel?.unmount()
  disposeBridge?.()
  disposeWebMCP?.()
}
window.addEventListener('pagehide', dispose, { once: true })
import.meta.hot?.dispose(dispose)
