import { item, label, value, dataListStyleProps } from '@codeui/styles/data-list'
import type { JSX } from 'solid-js'

import { cx } from '../styles'

import fieldStyles from './field.module.css'

export const fields = dataListStyleProps({ layout: 'rows', class: cx(fieldStyles.pmFields) })

export function Field(props: { label: string; children: JSX.Element }): JSX.Element {
  return (
    <div class={item}>
      <dt class={label}>{props.label}</dt>
      <dd class={value}>{props.children}</dd>
    </div>
  )
}
