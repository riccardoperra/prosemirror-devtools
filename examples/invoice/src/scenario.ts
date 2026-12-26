import type { Editor } from '@tiptap/core'

import type { CollabSession } from './collab/session'
import type { DevtoolsActions } from './devtools/context'

/** Visible names of the inspector panels, as the tabs label them, plus two viewers outside it. */
export type InspectorPanel =
  | 'State'
  | 'Selection'
  | 'Transactions'
  | 'Events & commands'
  | 'Performance'
  | 'Plugins'
  | 'Rendering'
  | 'Snapshots'
  | 'Context'
  | 'Invoice'
  | 'WebMCP'
  | 'Recording viewer'
  | 'Chrome Performance panel'

/** The inspector groups panels under top-level section tabs. */
export const panelSections: Record<InspectorPanel, string> = {
  State: 'Document',
  Selection: 'Document',
  Transactions: 'Timeline',
  'Events & commands': 'Timeline',
  Performance: 'Performance',
  Plugins: 'Plugins',
  Rendering: 'Plugins',
  Snapshots: 'Snapshots',
  Context: 'Context',
  Invoice: 'Invoice',
  WebMCP: 'WebMCP',
  'Recording viewer': 'Recording viewer',
  'Chrome Performance panel': 'Chrome Performance panel'
}

export interface Scenario {
  readonly id: string
  readonly title: string
  readonly description: string
  /** Listed only in that mode. Without it, the scenario runs in both. */
  readonly mode?: 'solo' | 'room'
  /**
   * Scenarios that need diagnostics get the devtools shell's actions, or null when it is off.
   * Room scenarios get the collaboration session, which is null under `?solo`.
   */
  run(
    editor: Editor,
    devtools: DevtoolsActions | null,
    collab: CollabSession | null
  ): boolean | Promise<boolean>
  /** Where to look, best place first. */
  readonly inspect: readonly { readonly panel: InspectorPanel; readonly observe: string }[]
}
