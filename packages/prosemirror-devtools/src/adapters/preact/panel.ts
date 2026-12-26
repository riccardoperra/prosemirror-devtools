import { h, type JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'

import { ProseMirrorDevtoolsCore } from '../core'
import type { ProseMirrorDevtoolsAdapterPanelProps } from '../types'

export type ProseMirrorDevtoolsPreactInit = ProseMirrorDevtoolsAdapterPanelProps

export function ProseMirrorDevtoolsPanel(props: ProseMirrorDevtoolsPreactInit = {}): JSX.Element {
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

  return h('div', { ref: host, style: { height: '100%' } })
}
