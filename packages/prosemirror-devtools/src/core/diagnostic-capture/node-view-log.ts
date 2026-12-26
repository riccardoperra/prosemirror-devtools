import type { DevtoolsNodeViewRecord, NodeViewOperation, NodeViewOrigin } from '../diagnostics'
import { monotonicNow } from '../store/transaction-measurement'
import { evictOldest } from './evict-oldest'
import { describeError } from './metadata'

export type PositionReader = () => unknown

function isPositionReader(value: unknown): value is PositionReader {
  return typeof value === 'function'
}

export function readPositionReader(getPos: unknown): PositionReader | undefined {
  return isPositionReader(getPos) ? getPos : undefined
}

export class TrackedNodeView {
  #record: DevtoolsNodeViewRecord
  #published: DevtoolsNodeViewRecord | undefined
  #positionReader: WeakRef<PositionReader> | undefined

  constructor({
    id,
    origin,
    positionReader
  }: {
    id: number
    origin: NodeViewOrigin
    positionReader: PositionReader | undefined
  }) {
    const now = Date.now()
    this.#record = {
      id,
      pluginKey: origin.pluginKey,
      pluginLabel: origin.pluginLabel,
      nodeType: origin.nodeType,
      position: null,
      createdAt: now,
      updatedAt: now,
      destroyed: false,
      updates: 0,
      destroys: 0,
      totalDuration: 0,
      lastDuration: 0,
      error: null
    }
    this.#positionReader = positionReader ? new WeakRef(positionReader) : undefined
  }

  get id(): number {
    return this.#record.id
  }

  get destroyed(): boolean {
    return this.#record.destroyed
  }

  measure<T>(operation: NodeViewOperation, run: () => T): T {
    const startedAt = monotonicNow()
    this.#published = undefined
    if (operation === 'update') this.#record.updates += 1
    if (operation === 'destroy') {
      this.#record.destroys += 1
      this.#markDestroyed()
    }
    try {
      return run()
    } catch (error) {
      this.#record.error = describeError(error)
      if (operation === 'create') this.#markDestroyed()
      throw error
    } finally {
      this.#record.lastDuration = Math.max(0, monotonicNow() - startedAt)
      this.#record.totalDuration += this.#record.lastDuration
      this.#record.updatedAt = Date.now()
    }
  }

  publish(): DevtoolsNodeViewRecord {
    const position = this.#positionOrNullWhenDetached()
    if (this.#published === undefined || this.#published.position !== position) {
      this.#published = { ...this.#record, position }
    }
    return this.#published
  }

  resetCounters(): void {
    this.#record = {
      ...this.#record,
      updates: 0,
      destroys: 0,
      totalDuration: 0,
      lastDuration: 0,
      error: null
    }
    this.#published = undefined
  }

  #markDestroyed(): void {
    this.#record.destroyed = true
    this.#positionReader = undefined
  }

  #positionOrNullWhenDetached(): number | null {
    if (this.#record.destroyed) return null
    try {
      const position = this.#positionReader?.deref()?.()
      return typeof position === 'number' && Number.isFinite(position) ? position : null
    } catch {
      return null
    }
  }
}

export class NodeViewLog {
  readonly #views = new Map<number, TrackedNodeView>()
  #nextId = 0
  #discarded = 0

  retention(): { observed: number; discarded: number } {
    return { observed: this.#nextId, discarded: this.#discarded }
  }

  reserveId(): number {
    return ++this.#nextId
  }

  add(view: TrackedNodeView, budget: number): void {
    this.#views.set(view.id, view)
    this.trim(budget)
  }

  get(id: number): TrackedNodeView | undefined {
    return this.#views.get(id)
  }

  publish(): DevtoolsNodeViewRecord[] {
    return Array.from(this.#views.values(), (view) => view.publish())
  }

  trim(budget: number): void {
    this.#discarded += evictOldest(this.#views, budget)
  }

  clearDestroyedAndResetCounters(): void {
    for (const [id, view] of this.#views) {
      if (view.destroyed) {
        this.#discarded += 1
        this.#views.delete(id)
      } else {
        view.resetCounters()
      }
    }
  }

  clear(): void {
    this.#views.clear()
  }
}
