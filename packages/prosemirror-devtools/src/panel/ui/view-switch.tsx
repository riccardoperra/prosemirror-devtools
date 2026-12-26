import { segment, segmentedControlStyleProps, list } from '@codeui/styles/segmentedcontrol'
import { Index, type JSX } from 'solid-js'

import { cx } from '../styles'

import panelStyles from '../panel.module.css'
import navigationStyles from '../shell/navigation.module.css'

export interface ViewSwitchOption<T extends string> {
  readonly value: T
  readonly label: JSX.Element
  /** Accessible name when the visible label is not descriptive enough. */
  readonly ariaLabel?: string
}

/**
 * Two to four mutually exclusive views of the same data. See DESIGN.md, "View switch".
 */
export function ViewSwitch<T extends string>(props: {
  /** Accessible name of the group. */
  label: string
  value: T
  options: readonly ViewSwitchOption<T>[]
  onChange: (value: T) => void
  disabled?: boolean
}): JSX.Element {
  return (
    <div {...segmentedControlStyleProps({ size: 'xs', class: cx(panelStyles.pmViewSwitch) })}>
      <div aria-label={props.label} class={list} role="group">
        <Index each={props.options}>
          {(option) => (
            <button
              aria-label={option().ariaLabel}
              aria-pressed={props.value === option().value}
              class={cx(segment, navigationStyles.pmSegment)}
              data-selected={props.value === option().value ? '' : undefined}
              data-disabled={props.disabled ? '' : undefined}
              disabled={props.disabled}
              onClick={() => props.onChange(option().value)}
              type="button"
            >
              {option().label}
            </button>
          )}
        </Index>
      </div>
    </div>
  )
}
