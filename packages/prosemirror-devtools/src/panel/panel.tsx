import { createMemo, mergeProps, Show, type JSX } from 'solid-js'

import type { DevtoolsExtension } from '../core/extensions'
import { prosemirrorDevtoolsStore } from '../core/store/create-devtools-store'
import { resolveDispatchPresenters } from './features/dispatch/read-dispatch-effects'
import { PanelProvider } from './panel-provider'
import { resolvePanelRegistry } from './panel-registry'
import { DEFAULT_PERFORMANCE_FRAME_BUDGET_MS } from './panel.constants'
import type { ProseMirrorDevtoolsPanelProps } from './panel.types'
import { InspectionToolbar } from './shell/inspection-toolbar'
import { PanelContent } from './shell/panel-content'
import { PanelFrame } from './shell/panel-frame'
import { PanelNavigation } from './shell/panel-navigation'

import navigationStyles from './shell/navigation.module.css'

export type {
  ProseMirrorDevtoolsPanelProps,
  ProseMirrorDevtoolsPanelStyle,
  ProseMirrorDevtoolsTab
} from './panel.types'

const NO_EXTENSIONS: readonly DevtoolsExtension[] = []

export function ProseMirrorDevtoolsPanel(input: ProseMirrorDevtoolsPanelProps = {}): JSX.Element {
  const props = mergeProps(
    {
      store: prosemirrorDevtoolsStore,
      theme: 'system' as const,
      defaultTab: 'state' as const,
      extensions: NO_EXTENSIONS,
      embedded: false,
      performanceFrameBudgetMs: DEFAULT_PERFORMANCE_FRAME_BUDGET_MS
    },
    input
  )
  const groups = createMemo(() => resolvePanelRegistry(props.extensions))
  const dispatchPresenters = createMemo(() => resolveDispatchPresenters(props.extensions))

  return (
    <Show keyed when={props.store}>
      {(store) => (
        <PanelProvider
          activePanel={props.activePanel}
          defaultPanel={props.defaultPanel ?? props.defaultTab}
          onActivePanelChange={props.onActivePanelChange}
          groups={groups()}
          dispatchPresenters={dispatchPresenters()}
          store={store}
          styleTarget={props.styleTarget}
          theme={props.theme}
        >
          <PanelFrame class={props.className} embedded={props.embedded} style={props.style}>
            <header
              class={navigationStyles.pmHeader}
              data-embedded={props.embedded ? 'true' : undefined}
            >
              <PanelNavigation embedded={props.embedded} />
              <InspectionToolbar />
            </header>
            <PanelContent
              performanceDetailThresholdMs={props.performanceDetailThresholdMs}
              performanceFrameBudgetMs={props.performanceFrameBudgetMs}
            />
          </PanelFrame>
        </PanelProvider>
      )}
    </Show>
  )
}
