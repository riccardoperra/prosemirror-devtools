export function tabsIn(root: ParentNode, listName: string): HTMLButtonElement[] {
  const list = root.querySelector(`[role="tablist"][aria-label="${listName}"]`)
  return Array.from(list?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
}

export function sectionTab(root: ParentNode, title: string): HTMLButtonElement {
  const tab = tabsIn(root, 'Inspector sections').find((button) =>
    button.textContent?.startsWith(title)
  )
  if (!tab) throw new Error(`No "${title}" section tab.`)
  return tab
}
