import type { DevtoolsDecorationSource } from '../../../core/diagnostics'

export interface DecorationListEntry {
  id: string
  source: DevtoolsDecorationSource
  range: DevtoolsDecorationSource['ranges'][number]
}

/** Count retained observations while materializing only the visible page. */
export function collectDecorationRows(
  sources: readonly DevtoolsDecorationSource[],
  { plugin, kind, limit }: { plugin: string; kind: string; limit: number }
): { rows: readonly DecorationListEntry[]; total: number } {
  const rows: DecorationListEntry[] = []
  let total = 0
  for (const source of sources) {
    if (plugin && source.pluginKey !== plugin) continue
    if (kind === 'all') {
      total += source.ranges.length
      for (const [index, range] of source.ranges.entries()) {
        if (rows.length >= limit) break
        rows.push({ id: `${source.id}:${index}`, source, range })
      }
    } else {
      for (const [index, range] of source.ranges.entries()) {
        if (range.kind !== kind) continue
        total++
        if (rows.length < limit) rows.push({ id: `${source.id}:${index}`, source, range })
      }
    }
  }
  return { rows, total }
}
