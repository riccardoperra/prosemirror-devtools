import { iconButtonStyleProps } from '@codeui/styles/iconbutton'
import { createMemo, createSignal, untrack, For, mergeProps, Show, type JSX } from 'solid-js'

import { cx } from './styles'
import { action } from './ui/controls'
import { Icon } from './ui/icon'

import dataStyles from './ui/data.module.css'
import rowStyles from './ui/rows.module.css'

const copyAction = iconButtonStyleProps({
  variant: 'secondary',
  size: 'xs',
  ghost: true,
  class: cx(dataStyles.pmJsonActions)
})

export interface JsonTreeProps {
  value: unknown
  name?: string | undefined
  defaultExpandedDepth?: number
}

const NO_ANCESTORS: readonly object[] = []
const PAGE_SIZE = 100

function plainText(value: unknown): string {
  try {
    return String(value)
  } catch {
    return '[unprintable]'
  }
}

function text(value: unknown, space?: number): string {
  try {
    return JSON.stringify(value, null, space) ?? plainText(value)
  } catch {
    return plainText(value)
  }
}

function CopyValue(props: { value: unknown }): JSX.Element {
  const [notice, setNotice] = createSignal('')
  const copy = async (target: Document) => {
    const clipboard = target.defaultView?.navigator.clipboard
    if (!clipboard) {
      setNotice('Clipboard unavailable')
      return
    }
    try {
      await clipboard.writeText(text(props.value, 2))
      setNotice('Copied')
    } catch {
      setNotice('Copy failed')
    }
  }
  return (
    <>
      <button
        {...copyAction}
        aria-label="Copy value"
        title="Copy JSON"
        type="button"
        onBlur={() => setNotice('')}
        onClick={(event) => void copy(event.currentTarget.ownerDocument)}
      >
        <Icon name="copy" />
      </button>
      <Show when={notice()}>
        <span class={rowStyles.pmMuted} role="status">
          {notice()}
        </span>
      </Show>
    </>
  )
}

function primitive(value: unknown): JSX.Element {
  if (value === null) return <span class={dataStyles.pmJsonNull}>null</span>
  if (typeof value === 'string') {
    return <span class={dataStyles.pmJsonString}>{JSON.stringify(value)}</span>
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    return <span class={dataStyles.pmJsonNumber}>{String(value)}</span>
  }
  if (typeof value === 'boolean') {
    return <span class={dataStyles.pmJsonBoolean}>{String(value)}</span>
  }
  return <span class={dataStyles.pmJsonString}>{text(value)}</span>
}

function keys(value: unknown): string[] {
  if (value === null || typeof value !== 'object') return []
  try {
    return Object.keys(value)
  } catch {
    return []
  }
}

function readProperty(value: unknown, key: string): unknown {
  try {
    return (value as Record<string, unknown>)[key]
  } catch {
    return '[Unable to read property]'
  }
}

function summary(value: unknown, size: number): string {
  if (Array.isArray(value)) return `Array(${value.length})`
  if (value && typeof value === 'object') {
    let type = ''
    try {
      const candidate: unknown = Object.getOwnPropertyDescriptor(value, 'type')?.value
      if (typeof candidate === 'string') type = ` · ${candidate}`
    } catch {
      return `{${size}}`
    }
    return `{${size}}${type}`
  }
  return ''
}

interface JsonNodeProps {
  name?: string | undefined
  value: unknown
  depth: number
  defaultExpandedDepth: number
  ancestors: readonly object[]
}

function JsonNode(props: JsonNodeProps): JSX.Element {
  const isObject = createMemo(() => props.value !== null && typeof props.value === 'object')
  const circular = createMemo(() => isObject() && props.ancestors.includes(props.value as object))
  const expandable = createMemo(() => isObject() && !circular())
  const [expanded, setExpanded] = createSignal(
    untrack(() => props.depth < props.defaultExpandedDepth)
  )
  const [visibleCount, setVisibleCount] = createSignal(PAGE_SIZE)
  const childKeys = createMemo(() => (expandable() ? keys(props.value) : []))
  const visibleKeys = createMemo(() => (expanded() ? childKeys().slice(0, visibleCount()) : []))
  const childAncestors = createMemo(() =>
    isObject() ? [...props.ancestors, props.value as object] : props.ancestors
  )

  return (
    <div class={dataStyles.pmJsonNode}>
      <div class={dataStyles.pmJsonRow} style={{ '--depth': props.depth } as JSX.CSSProperties}>
        <Show when={expandable()} fallback={<span class={dataStyles.pmJsonToggle} />}>
          <button
            aria-expanded={expanded()}
            aria-label={expanded() ? 'Collapse value' : 'Expand value'}
            class={dataStyles.pmJsonToggle}
            onClick={() => setExpanded((current) => !current)}
            type="button"
          >
            {expanded() ? '▾' : '▸'}
          </button>
        </Show>
        <Show when={props.name !== undefined}>
          <span class={dataStyles.pmJsonKey}>{props.name}</span>
          <span class={rowStyles.pmMuted}>:</span>
        </Show>
        <Show
          when={expandable()}
          fallback={
            <Show when={circular()} fallback={primitive(props.value)}>
              <span class={dataStyles.pmJsonString}>[Circular]</span>
            </Show>
          }
        >
          <span class={dataStyles.pmJsonSummary}>{summary(props.value, childKeys().length)}</span>
        </Show>
        <CopyValue value={props.value} />
      </div>
      <Show when={expandable() && expanded()}>
        <For each={visibleKeys()}>
          {(key) => {
            const child = createMemo(() => readProperty(props.value, key))
            return (
              <JsonNode
                ancestors={childAncestors()}
                defaultExpandedDepth={props.defaultExpandedDepth}
                depth={props.depth + 1}
                name={key}
                value={child()}
              />
            )
          }}
        </For>
        <Show when={childKeys().length > visibleCount()}>
          <button
            {...action}
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            type="button"
          >
            Show more ({childKeys().length - visibleCount()} remaining)
          </button>
        </Show>
      </Show>
    </div>
  )
}

export function JsonTree(input: JsonTreeProps): JSX.Element {
  const props = mergeProps({ defaultExpandedDepth: 2 }, input)
  return (
    <div class={dataStyles.pmJson}>
      <JsonNode
        ancestors={NO_ANCESTORS}
        defaultExpandedDepth={props.defaultExpandedDepth}
        depth={0}
        name={props.name}
        value={props.value}
      />
    </div>
  )
}
