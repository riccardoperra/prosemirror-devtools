import { badgeStyleProps, type BadgeTone } from '@codeui/styles/badge'
import type { JSX } from 'solid-js'

export function Badge(props: { children: JSX.Element; tone?: BadgeTone | undefined }): JSX.Element {
  return (
    <span {...badgeStyleProps({ size: 'sm', tone: props.tone ?? 'neutral' })}>
      {props.children}
    </span>
  )
}
