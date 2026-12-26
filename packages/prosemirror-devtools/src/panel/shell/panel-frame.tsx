import type { JSX } from 'solid-js'

import { usePanelAppearance } from '../panel-provider'
import type { ProseMirrorDevtoolsPanelStyle } from '../panel.types'
import { cx } from '../styles'

import panelStyles from '../panel.module.css'

export interface PanelFrameProps {
  class: string | undefined
  embedded: boolean
  style: ProseMirrorDevtoolsPanelStyle | undefined
  children: JSX.Element
}

export function PanelFrame(props: PanelFrameProps): JSX.Element {
  const appearance = usePanelAppearance()

  return (
    <section
      aria-label="ProseMirror Inspector"
      class={cx(panelStyles.pmDevtools, props.class)}
      data-prosemirror-ui=""
      data-cui-theme={appearance.resolvedTheme()}
      data-density={appearance.density()}
      data-embedded={props.embedded ? 'true' : undefined}
      data-theme={appearance.resolvedTheme()}
      style={props.style}
    >
      {props.children}
    </section>
  )
}
