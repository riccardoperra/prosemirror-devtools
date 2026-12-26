import { createEffect, onCleanup, type Accessor } from 'solid-js'

function revealTab(element: HTMLButtonElement | undefined): void {
  const tabList = element?.parentElement
  if (!element || !tabList) return
  const tabRect = element.getBoundingClientRect()
  const listRect = tabList.getBoundingClientRect()
  const offset =
    tabRect.width > listRect.width || tabRect.left < listRect.left
      ? tabRect.left - listRect.left
      : Math.max(0, tabRect.right - listRect.right)
  if (offset !== 0) tabList.scrollLeft += offset
}

export function useTabList({
  activeId,
  onSelect,
  tabs
}: {
  activeId: Accessor<string>
  onSelect: (id: string) => void
  tabs: Accessor<readonly Readonly<{ id: string }>[]>
}): {
  handleKeyDown: (event: KeyboardEvent) => void
  registerTab: (panelId: string, element: HTMLButtonElement | null) => void
} {
  const tabRefs = new Map<string, HTMLButtonElement>()

  const registerTab = (panelId: string, element: HTMLButtonElement | null): void => {
    if (element) {
      tabRefs.set(panelId, element)
    } else {
      tabRefs.delete(panelId)
    }
  }

  createEffect(() => {
    tabs()
    const active = tabRefs.get(activeId())
    const list = active?.parentElement
    revealTab(active)
    const Observer = list?.ownerDocument.defaultView?.ResizeObserver
    if (!list || !Observer) return
    const observer = new Observer(() => revealTab(active))
    observer.observe(list)
    onCleanup(() => observer.disconnect())
  })

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    const currentTabs = tabs()
    if (currentTabs.length === 0) return
    const focusedIndex = currentTabs.findIndex(({ id }) => tabRefs.get(id) === event.target)
    const currentIndex =
      focusedIndex >= 0 ? focusedIndex : currentTabs.findIndex(({ id }) => id === activeId())
    const elementAtIndex = tabRefs.get(currentTabs[currentIndex]?.id ?? '')
    const nextIndex = tabIndexForKey({
      element: elementAtIndex,
      key: event.key,
      currentIndex,
      length: currentTabs.length
    })
    if (nextIndex === undefined) return
    event.preventDefault()
    const nextTab = currentTabs[nextIndex]
    if (!nextTab) return
    onSelect(nextTab.id)
    const element = tabRefs.get(nextTab.id)
    element?.focus({ preventScroll: true })
    revealTab(element)
  }

  return { handleKeyDown, registerTab }
}

function tabIndexForKey({
  element,
  key,
  currentIndex,
  length
}: {
  element: HTMLButtonElement | undefined
  key: string
  currentIndex: number
  length: number
}): number | undefined {
  if (key === 'Home') return 0
  if (key === 'End') return length - 1
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return undefined
  const direction = element?.ownerDocument.defaultView?.getComputedStyle(element).direction
  const forward = (key === 'ArrowRight') !== (direction === 'rtl')
  return (currentIndex + (forward ? 1 : -1) + length) % length
}
