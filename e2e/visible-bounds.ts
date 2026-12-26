import type { Locator } from '@playwright/test'

export async function visibleBounds(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`Expected a visible element for ${locator}`)
  return box
}
