import { tooltipStyleProps } from '@codeui/styles/tooltip'
import { createEffect, createSignal, onCleanup, Show, type JSX } from 'solid-js'

import { cx } from '../styles'
import { PanelTabList } from './panel-tab-list'
import { PanelToolbar, type PanelToolbarProps } from './panel-toolbar'

import navigationStyles from './navigation.module.css'

const HOVER_DELAY_MS = 700
const SKIP_DELAY_MS = 400

interface Hint {
  label: string
  center: number
  keyboard: boolean
}

export function PanelNavigation(props: PanelToolbarProps): JSX.Element {
  let bar!: HTMLDivElement
  let timer: ReturnType<typeof setTimeout> | undefined
  let instantUntil = 0
  const [hint, setHint] = createSignal<Hint>()

  function dismiss() {
    clearTimeout(timer)
    setHint(undefined)
  }

  function describe(target: Element, keyboard: boolean) {
    const control = target.closest<HTMLElement>('[data-pm-hint]')
    if (!control || (keyboard && !control.matches(':focus-visible'))) return
    const label = control.dataset.pmHint
    if (!label) return
    const text = control.querySelector(`.${navigationStyles.pmSectionLabel}`)
    if (text && text.scrollWidth <= text.clientWidth) return
    clearTimeout(timer)
    const show = () => {
      if (!bar.contains(control)) return
      const bounds = bar.getBoundingClientRect()
      const box = control.getBoundingClientRect()
      setHint({ label, center: box.left + box.width / 2 - bounds.left, keyboard })
    }
    if (keyboard || performance.now() < instantUntil) {
      show()
    } else {
      timer = setTimeout(show, HOVER_DELAY_MS)
    }
  }

  createEffect(() => {
    if (!hint()) return
    const doc = bar.ownerDocument
    const width = bar.clientWidth
    const Observer = doc.defaultView?.ResizeObserver
    const observer =
      Observer &&
      new Observer(() => {
        if (bar.clientWidth !== width) dismiss()
      })
    observer?.observe(bar)
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    doc.addEventListener('keydown', escape)
    onCleanup(() => {
      instantUntil = performance.now() + SKIP_DELAY_MS
      doc.removeEventListener('keydown', escape)
      observer?.disconnect()
    })
  })
  onCleanup(() => clearTimeout(timer))

  return (
    <div
      class={navigationStyles.pmHeaderNavigation}
      ref={bar}
      onPointerOver={(event) => {
        if (event.pointerType === 'mouse' && !event.buttons) describe(event.target, false)
      }}
      onPointerOut={() => {
        if (!hint()?.keyboard) dismiss()
      }}
      onPointerDown={dismiss}
      onClick={dismiss}
      onFocusIn={(event) => describe(event.target, true)}
      onFocusOut={dismiss}
    >
      <PanelTabList />
      <PanelToolbar embedded={props.embedded} />
      <Show when={hint()}>
        {(value) => (
          <span
            {...tooltipStyleProps({ class: cx(navigationStyles.pmHint) })}
            role="tooltip"
            data-expanded=""
            data-motion="none"
            style={{ '--pm-hint-center': `${value().center}px` }}
          >
            {value().label}
          </span>
        )}
      </Show>
    </div>
  )
}
