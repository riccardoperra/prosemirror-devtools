export function compositeKey(parts: readonly (string | number | undefined)[]): string {
  return parts
    .map((part) => (part === undefined ? '~' : `${String(part).length}:${String(part)}`))
    .join('')
}
