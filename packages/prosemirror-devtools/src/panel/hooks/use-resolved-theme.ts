import { createEffect, createMemo, createSignal, onCleanup, type Accessor } from 'solid-js'

import type { DevtoolsTheme } from '../../core/types'

export function useResolvedTheme(
  theme: Accessor<DevtoolsTheme>,
  ownerDocument: Accessor<Document>
): Accessor<'light' | 'dark'> {
  const [prefersDark, setPrefersDark] = createSignal(false)

  createEffect(() => {
    const host = ownerDocument().defaultView
    if (!host?.matchMedia) return
    const query = host.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setPrefersDark(query.matches)
    update()
    query.addEventListener('change', update)
    onCleanup(() => query.removeEventListener('change', update))
  })

  return createMemo(() => {
    const requested = theme()
    if (requested !== 'system') return requested
    return prefersDark() ? 'dark' : 'light'
  })
}
