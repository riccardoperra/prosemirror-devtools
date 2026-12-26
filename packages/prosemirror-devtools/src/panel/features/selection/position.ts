import type { Node as ProseMirrorNode, ResolvedPos } from 'prosemirror-model'

/** A node shown next to a position. `node` may be a cut text node; `target` is where the whole node starts. */
export type PositionNodeRef = Readonly<{
  node: ProseMirrorNode
  from: number
  to: number
  target: number
  isRoot: boolean
}>

export type PositionPlace = 'empty' | 'start' | 'end' | 'inside'

function placeIn(parent: ProseMirrorNode, offset: number): PositionPlace {
  if (parent.content.size === 0) return 'empty'
  if (offset === 0) return 'start'
  return offset === parent.content.size ? 'end' : 'inside'
}

/** What a resolved position says, in the terms `ResolvedPos` uses. */
export function describePosition(position: ResolvedPos) {
  const { parent, parentOffset, textOffset } = position
  const nodeAtDepth = (depth: number): PositionNodeRef => {
    const node = position.node(depth)
    const from = depth === 0 ? 0 : position.before(depth)
    return {
      node,
      from,
      to: depth === 0 ? node.content.size : position.after(depth),
      target: from,
      isRoot: depth === 0
    }
  }
  const parentRef = nodeAtDepth(position.depth)
  const ancestors = Array.from({ length: position.depth }, (_, depth) => nodeAtDepth(depth))
  const before = position.nodeBefore
  const after = position.nodeAfter
  return {
    pos: position.pos,
    depth: position.depth,
    parentOffset,
    textOffset,
    path: [...ancestors, parentRef],
    parent: parentRef,
    nodeBefore: before
      ? {
          node: before,
          from: position.pos - before.nodeSize,
          to: position.pos,
          target: position.pos - before.nodeSize,
          isRoot: false
        }
      : null,
    nodeAfter: after
      ? {
          node: after,
          from: position.pos,
          to: position.pos + after.nodeSize,
          target: position.pos - textOffset,
          isRoot: false
        }
      : null,
    place: placeIn(parent, parentOffset),
    marks: position.marks()
  }
}
