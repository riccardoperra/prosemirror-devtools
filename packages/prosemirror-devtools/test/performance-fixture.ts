import { afterEach, beforeEach, vi } from 'vitest'

const pending = new Map<number, () => void>()
let id = 0

beforeEach(() => {
  vi.stubGlobal('requestIdleCallback', (run: () => void) => {
    pending.set(++id, run)
    return id
  })
  vi.stubGlobal('cancelIdleCallback', (handle: number) => pending.delete(handle))
})

export async function flush(callback: () => void | Promise<void>): Promise<void> {
  await callback()
  for (const [handle, run] of pending) {
    pending.delete(handle)
    run()
  }
}

afterEach(() => {
  pending.clear()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
