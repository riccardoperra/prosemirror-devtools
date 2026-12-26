import type { DevtoolsStore } from '../src/core'

export function firstProjection(store: DevtoolsStore, id: string, index: number) {
  return store.getInstance(id)?.transactions.at(index)?.inspection?.projections[0]
}
