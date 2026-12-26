import { createEffect, type Accessor } from 'solid-js'
import { delegateEvents, DelegatedEvents } from 'solid-js/web'

import { ensurePanelStyles } from '../styles'

export function usePanelDocument(styleTarget: Accessor<Document | undefined>): Accessor<Document> {
  const ownerDocument = () => styleTarget() ?? document
  createEffect(() => {
    const target = ownerDocument()
    if (target === document) return
    ensurePanelStyles(target)
    delegateEvents(Array.from(DelegatedEvents), target)
  })
  return ownerDocument
}
