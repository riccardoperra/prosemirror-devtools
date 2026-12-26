import { islandStyleProps } from '@codeui/styles/island'
import { resizableParts, resizableStyleProps } from '@codeui/styles/resizable'
import { children, createSignal, createUniqueId, onCleanup, onMount, type JSX } from 'solid-js'

import { cx } from '../styles'

import splitStyles from './resizable-split.module.css'

export const MIN_PRIMARY = 280
export const MIN_DETAIL = 280
export const MAX_PRIMARY = 480
export const DIVIDER_SIZE = 8
const DEFAULT_PRIMARY_WIDTH = 360
const KEY_STEP = 24

export function maxPrimaryWidth(containerWidth: number): number {
  return Math.max(MIN_PRIMARY, Math.min(MAX_PRIMARY, containerWidth - MIN_DETAIL - DIVIDER_SIZE))
}

export function defaultPrimaryWidth(containerWidth: number): number {
  return Math.min(DEFAULT_PRIMARY_WIDTH, maxPrimaryWidth(containerWidth))
}

const handle = resizableStyleProps({
  orientation: 'horizontal',
  class: cx(splitStyles.pmSplitDivider)
})

interface SplitDrag {
  pointerId: number
  startX: number
  startWidth: number
  direction: 1 | -1
}

interface ResizableSplitProps {
  label: string
  layout?: 'sidebar' | 'comparison'
  children: [JSX.Element, JSX.Element]
  class?: string | undefined
  style?: JSX.CSSProperties
}

export function ResizableSplit(props: ResizableSplitProps): JSX.Element {
  const panes = children(() => props.children)
  const primaryId = `pm-split-primary-${createUniqueId()}`
  const [preferredWidth, setPreferredWidth] = createSignal<number>()
  const [containerWidth, setContainerWidth] = createSignal(0)
  const [drag, setDrag] = createSignal<SplitDrag>()
  let container!: HTMLDivElement

  const comparison = () => props.layout === 'comparison'
  const pane = () =>
    islandStyleProps({
      variant: comparison() ? 'default' : 'main',
      class: cx(splitStyles.pmIsland)
    })
  const maxWidth = () =>
    comparison()
      ? Math.max(MIN_PRIMARY, containerWidth() - MIN_DETAIL - DIVIDER_SIZE)
      : maxPrimaryWidth(containerWidth())
  const clampWidth = (value: number) => Math.max(MIN_PRIMARY, Math.min(maxWidth(), value))
  const currentWidth = () => {
    const preferred = preferredWidth()
    if (preferred !== undefined) return clampWidth(preferred)
    if (comparison()) return clampWidth(Math.round((containerWidth() - DIVIDER_SIZE) / 2))
    return defaultPrimaryWidth(containerWidth())
  }
  const direction = () =>
    container.ownerDocument.defaultView?.getComputedStyle(container).direction === 'rtl' ? -1 : 1

  onMount(() => {
    const measure = () => setContainerWidth(container.clientWidth)
    measure()
    const Observer = container.ownerDocument.defaultView?.ResizeObserver
    if (!Observer) return
    const observer = new Observer(measure)
    observer.observe(container)
    onCleanup(() => observer.disconnect())
  })

  return (
    <div
      data-cui={resizableParts.root}
      data-layout={props.layout ?? 'sidebar'}
      data-orientation="horizontal"
      class={cx(splitStyles.pmSplit, props.class)}
      ref={(element) => {
        container = element
      }}
      style={{
        ...props.style,
        '--pm-split-width': `${currentWidth()}px`
      }}
    >
      <div data-cui={resizableParts.panel} class={splitStyles.pmPrimary} id={primaryId}>
        <div {...pane()}>{panes.toArray()[0]}</div>
      </div>
      <button
        type="button"
        {...handle}
        aria-controls={primaryId}
        aria-label={props.label}
        aria-orientation="vertical"
        aria-valuemax={maxWidth()}
        aria-valuemin={MIN_PRIMARY}
        aria-valuenow={currentWidth()}
        aria-valuetext={`${currentWidth()} pixels`}
        data-dragging={drag() ? '' : undefined}
        onKeyDown={(event) => {
          let width: number
          switch (event.key) {
            case 'ArrowLeft':
            case 'ArrowRight': {
              const step = event.key === 'ArrowRight' ? direction() : -direction()
              if (event.shiftKey) {
                width = step > 0 ? maxWidth() : MIN_PRIMARY
              } else {
                width = currentWidth() + KEY_STEP * step
              }
              break
            }
            case 'Home':
              width = MIN_PRIMARY
              break
            case 'End':
              width = maxWidth()
              break
            default:
              return
          }
          event.preventDefault()
          event.stopPropagation()
          setPreferredWidth(clampWidth(width))
        }}
        onLostPointerCapture={(event) => {
          if (drag()?.pointerId === event.pointerId) setDrag(undefined)
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag()) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: currentWidth(),
            direction: direction()
          })
        }}
        onPointerMove={(event) => {
          const active = drag()
          if (!active || active.pointerId !== event.pointerId) return
          setPreferredWidth(
            clampWidth(active.startWidth + (event.clientX - active.startX) * active.direction)
          )
        }}
        role="separator"
        tabIndex={0}
      />
      <div data-cui={resizableParts.panel} class={splitStyles.pmDetail}>
        <div {...pane()}>{panes.toArray()[1]}</div>
      </div>
    </div>
  )
}
