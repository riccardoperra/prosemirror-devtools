import type { EditorState, Plugin } from 'prosemirror-state'
import type { EditorProps, NodeView } from 'prosemirror-view'

import {
  getDiagnosticsRecorder,
  isTimedNodeViewMethod,
  type DevtoolsDiagnosticsRecorder,
  type DevtoolsNodeViewTracker
} from './diagnostics'
import { prosemirrorDevtoolsStore } from './store/create-devtools-store'
import type { InstrumentPluginsOptions, PluginHook } from './types'

export type LooseFunction = (this: unknown, ...args: unknown[]) => unknown
type LooseRecord = Record<PropertyKey, unknown>
export type MeasureHook = <T>(hook: PluginHook, run: () => T) => T

export interface PluginHooks {
  readonly pluginKey: string
  readonly pluginLabel: string
  readonly measure: MeasureHook
  readonly diagnostics: (() => DevtoolsDiagnosticsRecorder | undefined) | undefined
}

export function isInstrumentationActive(
  options: Pick<InstrumentPluginsOptions, 'isActive'>
): boolean {
  return !options.isActive || options.isActive()
}

export function createPluginHooks(
  options: Omit<InstrumentPluginsOptions, 'getPluginLabel'>,
  pluginKey: string,
  pluginLabel: string
): PluginHooks {
  const store = options.store ?? prosemirrorDevtoolsStore
  const diagnostics = options.diagnostics
    ? () =>
        isInstrumentationActive(options) ? getDiagnosticsRecorder(options.diagnostics) : undefined
    : undefined
  const measure = <T>(hook: PluginHook, run: () => T): T => {
    if (!isInstrumentationActive(options)) return run()
    return store.measurePluginHook(
      options.instanceId,
      pluginKey,
      pluginLabel,
      hook,
      run,
      options.sessionId
    )
  }
  return { pluginKey, pluginLabel, measure, diagnostics }
}

function readWithPrivateFieldReceiver(target: object, property: PropertyKey): unknown {
  return Reflect.get(target, property, target) as unknown
}

function isFrozenMethod(target: object, property: string): boolean {
  const ownDescriptor = Reflect.getOwnPropertyDescriptor(target, property)
  return (
    ownDescriptor !== undefined &&
    ownDescriptor.configurable === false &&
    'value' in ownDescriptor &&
    ownDescriptor.writable === false
  )
}

function wrapNodeView(
  nodeView: NodeView,
  hooks: PluginHooks,
  tracker: DevtoolsNodeViewTracker | undefined
): NodeView {
  const { measure, diagnostics } = hooks
  const wrappers = new Map<PropertyKey, { source: LooseFunction; wrapped: LooseFunction }>()
  const destroy = () => {
    if (diagnostics?.()) tracker?.run('destroy', () => {})
  }
  return new Proxy(nodeView, {
    get(target, property) {
      const value = readWithPrivateFieldReceiver(target, property)
      if (!isTimedNodeViewMethod(property)) return value
      if (isFrozenMethod(target, property)) return value
      if (property === 'destroy' && (value === undefined || value === null) && tracker) {
        return destroy
      }
      if (typeof value !== 'function') return value
      const cached = wrappers.get(property)
      if (cached?.source === value) return cached.wrapped
      const source = value as LooseFunction
      const wrapped: LooseFunction = (...args: unknown[]) =>
        measure(`nodeView.${property}`, () =>
          tracker && diagnostics?.()
            ? tracker.run(property, () => Reflect.apply(source, target, args))
            : Reflect.apply(source, target, args)
        )
      wrappers.set(property, { source, wrapped })
      return wrapped
    }
  })
}

export function wrapNodeViewFactories<T extends object>(nodeViews: T, hooks: PluginHooks): T {
  const { measure, diagnostics, pluginKey, pluginLabel } = hooks
  return Object.fromEntries(
    Object.entries(nodeViews).map(([nodeName, factory]) => [
      nodeName,
      typeof factory === 'function'
        ? function (this: unknown, ...args: unknown[]) {
            return measure(`props.nodeViews.${nodeName}`, () => {
              const tracker = diagnostics?.()?.nodeView({
                pluginKey,
                pluginLabel,
                nodeType: nodeName,
                getPos: args[2]
              })
              const run = () => Reflect.apply(factory as LooseFunction, this, args)
              const result = tracker ? tracker.run('create', run) : run()
              return result && typeof result === 'object'
                ? wrapNodeView(result as NodeView, hooks, tracker)
                : result
            })
          }
        : factory
    ])
  ) as T
}

function wrapPropHandler({
  name,
  handler,
  hooks,
  originalPlugin
}: {
  name: string
  handler: LooseFunction
  hooks: PluginHooks
  originalPlugin: Plugin
}): LooseFunction {
  const { measure, diagnostics, pluginKey, pluginLabel } = hooks
  return function (this: unknown, ...args: unknown[]) {
    return measure(`props.${name}`, () => {
      const recorder = diagnostics?.()
      const run = () => Reflect.apply(handler, originalPlugin, args)
      if (recorder && name.startsWith('handle')) {
        return recorder.traceEvent({ kind: 'prop', name, pluginKey, pluginLabel }, args, run)
      }
      const result = run()
      if (recorder && name === 'decorations') {
        const state = args[0] as EditorState
        recorder.observeDecorations({
          pluginKey,
          pluginLabel,
          doc: state.doc,
          source: result as ReturnType<NonNullable<EditorProps['decorations']>>
        })
      }
      return result
    })
  }
}

function wrapDomEventHandlers(
  handlers: object,
  hooks: PluginHooks,
  originalPlugin: Plugin
): LooseRecord {
  const { measure, diagnostics, pluginKey, pluginLabel } = hooks
  return Object.fromEntries(
    Object.entries(handlers).map(([eventName, handler]) => [
      eventName,
      typeof handler === 'function'
        ? function (this: unknown, ...args: unknown[]) {
            return measure(`props.handleDOMEvents.${eventName}`, () => {
              const recorder = diagnostics?.()
              const run = () => Reflect.apply(handler as LooseFunction, originalPlugin, args)
              return recorder
                ? recorder.traceEvent(
                    { kind: 'dom-event', name: eventName, pluginKey, pluginLabel },
                    args,
                    run
                  )
                : run()
            })
          }
        : handler
    ])
  )
}

export function wrapProps(
  props: EditorProps<Plugin>,
  hooks: PluginHooks,
  originalPlugin: Plugin
): EditorProps<Plugin> {
  const wrapped: LooseRecord = { ...props }
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') {
      wrapped[name] = wrapPropHandler({
        name,
        handler: value as LooseFunction,
        hooks,
        originalPlugin
      })
    } else if (name === 'handleDOMEvents' && value && typeof value === 'object') {
      wrapped[name] = wrapDomEventHandlers(value, hooks, originalPlugin)
    } else if (name === 'nodeViews' && value && typeof value === 'object') {
      wrapped[name] = wrapNodeViewFactories(value, hooks)
    }
  }
  return wrapped as EditorProps<Plugin>
}
