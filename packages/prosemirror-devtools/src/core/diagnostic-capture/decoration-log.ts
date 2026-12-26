import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { Decoration, DecorationSource } from 'prosemirror-view'

import type {
  DecorationObservation,
  DevtoolsDecorationRange,
  DevtoolsDecorationSource
} from '../diagnostics'
import { evictOldest } from './evict-oldest'
import { dataPropertyMetadata } from './metadata'

interface DecorationFinder {
  find(start?: number, end?: number, predicate?: (spec: unknown) => boolean): Decoration[]
}

type DecorationWithRuntimeOnlyVariantFlags = Decoration & { inline?: boolean; widget?: boolean }

function isDecorationFinder(source: object): source is DecorationFinder {
  return 'find' in source && typeof source.find === 'function'
}

function decorationKind(
  decoration: DecorationWithRuntimeOnlyVariantFlags
): DevtoolsDecorationRange['kind'] {
  if (decoration.widget || decoration.from === decoration.to) return 'widget'
  return decoration.inline ? 'inline' : 'node'
}

class ObservedDecorationSource {
  readonly #observedDocument: WeakRef<ProseMirrorNode>
  #published: DevtoolsDecorationSource

  constructor(published: DevtoolsDecorationSource, observedDocument: ProseMirrorNode) {
    this.#published = published
    this.#observedDocument = new WeakRef(observedDocument)
  }

  publishFor(currentDocument: ProseMirrorNode | undefined): DevtoolsDecorationSource {
    const stale = this.#observedDocument.deref() !== currentDocument
    if (this.#published.stale !== stale) this.#published = { ...this.#published, stale }
    return this.#published
  }
}

/**
 * The range budget is enforced inside the `find` predicate, so ProseMirror's temporary result
 * array stays bounded as well as the retained ranges.
 */
export class DecorationLog {
  readonly #sources = new Map<string, ObservedDecorationSource>()
  #truncated = false

  get truncated(): boolean {
    return this.#truncated
  }

  observe(observation: DecorationObservation, budget: number): 'recorded' | 'unreadable' {
    let ranges: DevtoolsDecorationRange[]
    try {
      ranges = this.#collectRanges(observation.source, budget)
    } catch {
      return 'unreadable'
    }
    const { pluginKey, pluginLabel, doc } = observation
    this.#sources.delete(pluginKey)
    this.#sources.set(
      pluginKey,
      new ObservedDecorationSource(
        { id: pluginKey, pluginKey, pluginLabel, observedAt: Date.now(), stale: false, ranges },
        doc
      )
    )
    this.trim(budget)
    return 'recorded'
  }

  trim(budget: number): void {
    if (evictOldest(this.#sources, budget) > 0) this.#truncated = true
  }

  publishFor(currentDocument: ProseMirrorNode | undefined): DevtoolsDecorationSource[] {
    return Array.from(this.#sources.values(), (source) => source.publishFor(currentDocument))
  }

  clear(): void {
    this.#sources.clear()
  }

  #collectRanges(
    source: DecorationSource | null | undefined,
    budget: number
  ): DevtoolsDecorationRange[] {
    const ranges: DevtoolsDecorationRange[] = []
    const appendSet = (set: DecorationFinder): void => {
      if (ranges.length >= budget) {
        this.#truncated = true
        return
      }
      let remaining = budget - ranges.length
      const admitWithinBudget = (): boolean => {
        if (remaining <= 0) this.#truncated = true
        return remaining-- > 0
      }
      for (const decoration of set
        .find(undefined, undefined, admitWithinBudget)
        .slice(0, budget - ranges.length)) {
        ranges.push({
          from: decoration.from,
          to: decoration.to,
          kind: decorationKind(decoration),
          spec: dataPropertyMetadata(decoration.spec)
        })
      }
    }
    if (!source) return ranges
    if (typeof source.forEachSet === 'function') {
      source.forEachSet(appendSet)
    } else if (isDecorationFinder(source)) {
      appendSet(source)
    }
    return ranges
  }
}
