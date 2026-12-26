import { buttonStyleProps } from '@codeui/styles/button'
import { fieldStyleProps } from '@codeui/styles/field'
import { iconButtonStyleProps } from '@codeui/styles/iconbutton'
import { tableStyleProps } from '@codeui/styles/table'

import { cx } from '../styles'

import panelStyles from '../panel.module.css'
import controlStyles from './controls.module.css'

export const action = buttonStyleProps({ variant: 'secondary', size: 'xs' })
export const inlineAction = buttonStyleProps({ variant: 'secondary', size: 'xs', ghost: true })
export const primaryAction = buttonStyleProps({ variant: 'primary', size: 'sm' })
export const wrapAction = buttonStyleProps({
  variant: 'secondary',
  size: 'xs',
  class: cx(panelStyles.pmWrapText)
})
export const iconAction = iconButtonStyleProps({ variant: 'secondary', size: 'sm', ghost: true })
export const deleteAction = iconButtonStyleProps({ variant: 'negative', size: 'sm', ghost: true })
export const pickerAction = iconButtonStyleProps({ variant: 'tertiary', size: 'sm' })
export const selectField = fieldStyleProps({ size: 'sm', class: cx(controlStyles.pmSelect) })
export const searchField = fieldStyleProps({ size: 'xs', class: cx(controlStyles.pmSearch) })
export const numberField = fieldStyleProps({
  size: 'xs',
  class: cx(controlStyles.pmSearch, controlStyles.pmNumberInput)
})
export const dataTable = tableStyleProps({ size: 'sm', class: cx(controlStyles.pmTable) })

export const filterField = fieldStyleProps({ size: 'xs', class: cx(controlStyles.pmFilterField) })
