import { createElement, useEffect, useRef, type ReactElement } from 'react'

import { ProseMirrorDevtoolsCore } from '../core'
import type { ProseMirrorDevtoolsAdapterPanelProps } from '../types'

export type ProseMirrorDevtoolsReactInit = ProseMirrorDevtoolsAdapterPanelProps

export function ProseMirrorDevtoolsPanel(props: ProseMirrorDevtoolsReactInit = {}): ReactElement {
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<ProseMirrorDevtoolsCore | null>(null)

  useEffect(
    () => () => {
      instance.current?.unmount()
      instance.current = null
    },
    []
  )
  useEffect(() => {
    if (!host.current) return
    if (instance.current) {
      instance.current.update(props)
      return
    }
    const core = new ProseMirrorDevtoolsCore()
    core.mount(host.current, props)
    instance.current = core
  }, [props])

  // oxlint-disable-next-line react/refs -- React attaches this ref on commit. createElement only forwards it.
  return createElement('div', { ref: host, style: { height: '100%' } })
}
