import { alertStyleProps } from '@codeui/styles/alert'
import { islandStyleProps } from '@codeui/styles/island'
import { stackStyleProps } from '@codeui/styles/stack'
import { textStyleProps } from '@codeui/styles/text'

import { cx } from '../styles'

import panelStyles from '../panel.module.css'
import rowStyles from './rows.module.css'
import surfaceStyles from './surfaces.module.css'

export const workspace = islandStyleProps({ variant: 'main', class: cx(surfaceStyles.pmScroll) })
export const group = islandStyleProps({ variant: 'default', class: cx(surfaceStyles.pmSection) })
export const groupContent = islandStyleProps.content({ padding: '3' })
export const sections = stackStyleProps({ gap: '3' })
export const pane = islandStyleProps.content({ padding: '3', class: cx(surfaceStyles.pmPane) })
export const historyList = islandStyleProps.content({
  padding: '3',
  class: cx(surfaceStyles.pmHistoryList)
})

export const panelHeading = stackStyleProps({
  direction: 'row',
  gap: '2',
  align: 'center',
  wrap: 'true',
  class: cx(surfaceStyles.pmPaneHeader)
})
export const sectionHeading = stackStyleProps({
  direction: 'row',
  gap: '2',
  align: 'center',
  wrap: 'true',
  class: cx(surfaceStyles.pmDetailHeading)
})
export const sectionTitle = textStyleProps({ size: 'caption', tone: 'muted', weight: 'semibold' })
export const rowTitle = textStyleProps({
  size: 'caption',
  weight: 'medium',
  class: cx(surfaceStyles.pmRowTitle)
})
export const metadata = textStyleProps({
  size: 'xs',
  tone: 'muted',
  class: cx(surfaceStyles.pmRowDetail)
})
export const metrics = stackStyleProps({
  direction: 'row',
  gap: '1.5',
  align: 'center',
  wrap: 'true',
  class: cx(surfaceStyles.pmInspectorStats)
})
export const note = textStyleProps({ size: 'xs', tone: 'muted', class: cx(surfaceStyles.pmNote) })
export const warning = alertStyleProps({ tone: 'warning', fluid: true })

export const setup = islandStyleProps({ class: cx(surfaceStyles.pmScroll, panelStyles.pmSetup) })
export const snapshotCard = islandStyleProps({
  variant: 'default',
  class: cx(rowStyles.pmSnapshotCard)
})
export const chart = islandStyleProps({ variant: 'main', class: cx(surfaceStyles.pmChartIsland) })
export const splitGroup = islandStyleProps({
  variant: 'main',
  class: cx(surfaceStyles.pmSplitGroup)
})
export const toolbar = stackStyleProps({
  direction: 'row',
  gap: '2',
  align: 'center',
  wrap: 'true',
  class: cx(surfaceStyles.pmPaneHeader, surfaceStyles.pmPaneStatic)
})
