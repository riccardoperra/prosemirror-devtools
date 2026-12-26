export function evictOldest<K, V>(entries: Map<K, V>, limit: number): number {
  let evicted = 0
  for (const key of entries.keys()) {
    if (entries.size <= limit) break
    entries.delete(key)
    evicted += 1
  }
  return evicted
}
