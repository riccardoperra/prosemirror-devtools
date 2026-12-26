import { Mark, type Fragment, type Node as ProseMirrorNode } from 'prosemirror-model'

/**
 * A structural diff of two ProseMirror documents, written as JSON lines. Unchanged siblings fold
 * into one line, changed nodes open down to the fields that differ, and added or removed nodes
 * appear as one compact line each.
 */
export type DiffLine = Readonly<{
  kind: 'same' | 'add' | 'del' | 'fold'
  depth: number
  text: string
  /** Positions the line refers to, shown muted after it. */
  note?: string
  /** The untruncated text, when `text` was shortened. */
  full?: string
  /** The changed characters of a field change, as `[start, end)` offsets into `text`. */
  highlight?: readonly [number, number]
}>

export type DocumentDiff = Readonly<{
  lines: readonly DiffLine[]
  /** The changed region: `from` in both documents, `oldTo` before, `newTo` after. */
  range: { from: number; oldTo: number; newTo: number } | null
  truncated: boolean
}>

const MAX_LINES = 400
const MAX_LINE = 160
const CONTEXT = 48
const MAX_ALIGN = 4096

class LineWriter {
  readonly lines: DiffLine[] = []
  truncated = false

  push(line: DiffLine): void {
    if (this.lines.length >= MAX_LINES) {
      this.truncated = true
      return
    }
    if (line.text.length > MAX_LINE && !line.highlight) {
      this.lines.push({ ...line, text: `${line.text.slice(0, MAX_LINE)}…`, full: line.text })
    } else {
      this.lines.push(line)
    }
  }
}

function json(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function sameAttrs(a: ProseMirrorNode, b: ProseMirrorNode): boolean {
  return a.hasMarkup(a.type, b.attrs, a.marks)
}

function label(node: ProseMirrorNode): string {
  if (!node.isText) return node.type.name
  const text = node.text ?? ''
  return JSON.stringify(text.length > 20 ? `${text.slice(0, 20)}…` : text)
}

function commonEnds(a: string, b: string): [number, number] {
  const limit = Math.min(a.length, b.length)
  let prefix = 0
  while (prefix < limit && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (suffix < limit - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++
  return [prefix, suffix]
}

function fieldLine({
  kind,
  depth,
  key,
  value,
  start,
  end
}: {
  kind: 'add' | 'del'
  depth: number
  key: string
  value: string
  start: number
  end: number
}): DiffLine {
  const head = `"${key}": `
  let text = value
  let from = start
  let to = end
  if (value.length > MAX_LINE) {
    const cropStart = Math.max(0, start - CONTEXT)
    const cropEnd = Math.min(value.length, Math.max(end, start) + CONTEXT)
    const before = cropStart > 0 ? '…' : ''
    text = `${before}${value.slice(cropStart, cropEnd)}${cropEnd < value.length ? '…' : ''}`
    from = start - cropStart + before.length
    to = end - cropStart + before.length
  }
  const line: DiffLine = {
    kind,
    depth,
    text: head + text,
    highlight: [head.length + from, head.length + to]
  }
  return text === value ? line : { ...line, full: head + value }
}

function fieldChange(
  out: LineWriter,
  depth: number,
  { key, before, after }: { key: string; before: string; after: string }
) {
  const [start, suffix] = commonEnds(before, after)
  out.push(
    fieldLine({ kind: 'del', depth, key, value: before, start, end: before.length - suffix })
  )
  out.push(fieldLine({ kind: 'add', depth, key, value: after, start, end: after.length - suffix }))
}

function fold(out: LineWriter, depth: number, nodes: readonly ProseMirrorNode[]): void {
  if (nodes.length === 0) return
  const names = nodes.slice(0, 4).map(label).join(', ')
  out.push({
    kind: 'fold',
    depth,
    text: `⋯ ${nodes.length} unchanged: ${names}${nodes.length > 4 ? ', …' : ''}`
  })
}

function range(pos: number, node: ProseMirrorNode): string {
  return `${pos}–${pos + node.nodeSize}`
}

type Positioned = { node: ProseMirrorNode; pos: number }

function wholeNode(
  out: LineWriter,
  depth: number,
  { kind, entry }: Exclude<Operation, { kind: 'pair' }>
): void {
  out.push({ kind, depth, text: json(entry.node.toJSON()), note: range(entry.pos, entry.node) })
}

function children(fragment: Fragment, start: number): Positioned[] {
  const result: Positioned[] = []
  fragment.forEach((node, offset) => result.push({ node, pos: start + offset }))
  return result
}

function similarity(a: ProseMirrorNode, b: ProseMirrorNode): number {
  if (a === b || a.eq(b)) return 3
  if (a.type !== b.type) return 0
  const left = a.textContent
  const right = b.textContent
  const longest = Math.max(left.length, right.length)
  const [prefix, suffix] = commonEnds(left, right)
  const text = longest === 0 ? 1 : (prefix + suffix) / longest
  return 1 + text + (Mark.sameSet(a.marks, b.marks) ? 0.5 : 0)
}

type Operation =
  | { kind: 'pair'; before: Positioned; after: Positioned }
  | { kind: 'del'; entry: Positioned }
  | { kind: 'add'; entry: Positioned }

function pairInOrder(removed: readonly Positioned[], added: readonly Positioned[]): Operation[] {
  const operations: Operation[] = []
  for (const [index, before] of removed.entries()) {
    const after = added[index]
    operations.push(after ? { kind: 'pair', before, after } : { kind: 'del', entry: before })
  }
  for (const entry of added.slice(removed.length)) operations.push({ kind: 'add', entry })
  return operations
}

function alignmentScores(removed: readonly Positioned[], added: readonly Positioned[]) {
  const stride = added.length + 1
  const scores = new Float64Array((removed.length + 1) * stride)
  const score = (i: number, j: number) => scores[i * stride + j] ?? 0
  for (let i = removed.length - 1; i >= 0; i--) {
    const left = removed[i]
    if (!left) continue
    for (let j = added.length - 1; j >= 0; j--) {
      const right = added[j]
      if (!right) continue
      const weight = similarity(left.node, right.node)
      scores[i * stride + j] = Math.max(
        score(i + 1, j),
        score(i, j + 1),
        weight + score(i + 1, j + 1)
      )
    }
  }
  return score
}

function align(removed: readonly Positioned[], added: readonly Positioned[]): Operation[] {
  const cells = removed.length * added.length
  if (!cells || cells > MAX_ALIGN) return pairInOrder(removed, added)
  const score = alignmentScores(removed, added)
  const operations: Operation[] = []
  let i = 0
  let j = 0
  while (i < removed.length && j < added.length) {
    const before = removed[i]
    const after = added[j]
    if (!before || !after) break
    const weight = similarity(before.node, after.node)
    if (weight > 0 && score(i, j) === weight + score(i + 1, j + 1)) {
      operations.push({ kind: 'pair', before, after })
      i++
      j++
    } else if (score(i + 1, j) >= score(i, j + 1)) {
      operations.push({ kind: 'del', entry: before })
      i++
    } else {
      operations.push({ kind: 'add', entry: after })
      j++
    }
  }
  for (const entry of removed.slice(i)) operations.push({ kind: 'del', entry })
  for (const entry of added.slice(j)) operations.push({ kind: 'add', entry })
  return operations
}

type NodePair = { before: Positioned; after: Positioned }

function diffFragment(out: LineWriter, depth: number, pair: NodePair): void {
  const left = children(pair.before.node.content, pair.before.pos)
  const right = children(pair.after.node.content, pair.after.pos)
  const same = (i: number, j: number): boolean => {
    const a = left[i]
    const b = right[j]
    return !!a && !!b && a.node.eq(b.node)
  }
  let prefix = 0
  while (prefix < left.length && prefix < right.length && same(prefix, prefix)) prefix++
  let suffix = 0
  while (
    suffix < left.length - prefix &&
    suffix < right.length - prefix &&
    same(left.length - 1 - suffix, right.length - 1 - suffix)
  )
    suffix++

  fold(
    out,
    depth,
    left.slice(0, prefix).map(({ node }) => node)
  )
  let unchanged: ProseMirrorNode[] = []
  const flush = (): void => {
    fold(out, depth, unchanged)
    unchanged = []
  }
  for (const operation of align(
    left.slice(prefix, left.length - suffix),
    right.slice(prefix, right.length - suffix)
  )) {
    if (operation.kind === 'pair' && operation.before.node.eq(operation.after.node)) {
      unchanged.push(operation.before.node)
      continue
    }
    flush()
    if (operation.kind === 'pair') {
      diffNode(out, depth, operation)
    } else {
      wholeNode(out, depth, operation)
    }
  }
  flush()
  fold(
    out,
    depth,
    left.slice(left.length - suffix).map(({ node }) => node)
  )
}

function diffNode(out: LineWriter, depth: number, { before, after }: NodePair): void {
  const { node: a, pos: aPos } = before
  const { node: b, pos: bPos } = after
  const oldRange = range(aPos, a)
  const newRange = range(bPos, b)
  out.push({
    kind: 'same',
    depth,
    text: `{ "type": ${JSON.stringify(a.type.name)}`,
    note: oldRange === newRange ? oldRange : `${oldRange} → ${newRange}`
  })
  if (!sameAttrs(a, b))
    fieldChange(out, depth + 1, { key: 'attrs', before: json(a.attrs), after: json(b.attrs) })
  if (!Mark.sameSet(a.marks, b.marks)) {
    const marks = (node: ProseMirrorNode) => json(node.marks.map((mark) => mark.toJSON()))
    fieldChange(out, depth + 1, { key: 'marks', before: marks(a), after: marks(b) })
  }
  if (a.isText && a.text !== b.text) {
    fieldChange(out, depth + 1, {
      key: 'text',
      before: JSON.stringify(a.text),
      after: JSON.stringify(b.text)
    })
  }
  if (!a.isText && !a.content.eq(b.content)) {
    out.push({ kind: 'same', depth: depth + 1, text: `"content": [` })
    diffFragment(out, depth + 2, {
      before: { node: a, pos: aPos + 1 },
      after: { node: b, pos: bPos + 1 }
    })
    out.push({ kind: 'same', depth: depth + 1, text: ']' })
  }
  out.push({ kind: 'same', depth, text: '}' })
}

function changedRange(before: ProseMirrorNode, after: ProseMirrorNode): DocumentDiff['range'] {
  const from = before.content.findDiffStart(after.content)
  if (from === null) return null
  const end = before.content.findDiffEnd(after.content)
  if (!end) return null
  const overlap = Math.max(0, from - Math.min(end.a, end.b))
  return { from, oldTo: end.a + overlap, newTo: end.b + overlap }
}

export function diffDocuments(before: ProseMirrorNode, after: ProseMirrorNode): DocumentDiff {
  const out = new LineWriter()
  if (before.type !== after.type) {
    wholeNode(out, 0, { kind: 'del', entry: { node: before, pos: 0 } })
    wholeNode(out, 0, { kind: 'add', entry: { node: after, pos: 0 } })
  } else if (!before.eq(after)) {
    if (!sameAttrs(before, after)) {
      fieldChange(out, 0, { key: 'attrs', before: json(before.attrs), after: json(after.attrs) })
    }
    if (!before.content.eq(after.content))
      diffFragment(out, 0, { before: { node: before, pos: 0 }, after: { node: after, pos: 0 } })
  }
  return { lines: out.lines, range: changedRange(before, after), truncated: out.truncated }
}
