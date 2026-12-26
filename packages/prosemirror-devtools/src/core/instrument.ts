import { Plugin } from 'prosemirror-state'
import type { PluginSpec, PluginView, StateField } from 'prosemirror-state'
import type { EditorProps } from 'prosemirror-view'

import { compositeKey } from './composite-key'
import { getDiagnosticsRecorder, type DevtoolsDiagnosticsController } from './diagnostics'
import {
  createPluginHooks,
  isInstrumentationActive,
  wrapNodeViewFactories,
  wrapProps,
  type LooseFunction,
  type PluginHooks
} from './instrument-hooks'
import { prosemirrorDevtoolsStore } from './store/create-devtools-store'
import type { DevtoolsStore, InstrumentPluginsOptions } from './types'

type InstrumentedPluginMetadata = {
  original: Plugin
  instanceId: string
  sessionId: string | undefined
  pluginLabel: string
  isActive: (() => boolean) | undefined
  store: DevtoolsStore
  diagnostics: DevtoolsDiagnosticsController | undefined
}

type PluginInstrumentation = {
  original: Plugin
  store: DevtoolsStore
  options: InstrumentPluginsOptions
  hooks: PluginHooks
}

type FilterTransaction = NonNullable<PluginSpec<unknown>['filterTransaction']>
type AppendTransaction = NonNullable<PluginSpec<unknown>['appendTransaction']>
type CreatePluginView = NonNullable<PluginSpec<unknown>['view']>

const diagnosticsIds = new WeakMap<DevtoolsDiagnosticsController, number>()
let nextDiagnosticsId = 0

const instrumentedPlugins = new WeakMap<
  Plugin,
  WeakMap<DevtoolsStore, Map<string, WeakRef<Plugin>>>
>()
const instrumentedPluginMetadata = new WeakMap<Plugin, InstrumentedPluginMetadata>()

function runtimePluginKey(plugin: Plugin): string {
  return (plugin as unknown as { key: string }).key
}

function defaultPluginLabel(plugin: Plugin, index: number): string {
  const normalized = runtimePluginKey(plugin).replace(/\$\d*$/, '')
  return normalized === 'plugin' ? `plugin #${index + 1}` : normalized
}

function diagnosticsIdFor(diagnostics: DevtoolsDiagnosticsController | undefined): number {
  if (!diagnostics) return 0
  const diagnosticsId = diagnosticsIds.get(diagnostics) ?? ++nextDiagnosticsId
  diagnosticsIds.set(diagnostics, diagnosticsId)
  return diagnosticsId
}

function isInstrumentedFor(
  metadata: InstrumentedPluginMetadata,
  {
    options,
    store,
    pluginLabel
  }: { options: InstrumentPluginsOptions; store: DevtoolsStore; pluginLabel: string }
): boolean {
  return (
    metadata.instanceId === options.instanceId &&
    metadata.sessionId === options.sessionId &&
    metadata.pluginLabel === pluginLabel &&
    metadata.isActive === options.isActive &&
    metadata.diagnostics === options.diagnostics &&
    metadata.store === store
  )
}

function wrapStateField(
  field: StateField<unknown>,
  { original, hooks }: PluginInstrumentation
): StateField<unknown> {
  const wrappedState: StateField<unknown> = {
    init(config, state) {
      return hooks.measure('state.init', () => field.init.call(original, config, state))
    },
    apply(...stateFieldApplyArguments) {
      return hooks.measure('state.apply', () =>
        field.apply.call(original, ...stateFieldApplyArguments)
      )
    }
  }
  if (field.toJSON) {
    wrappedState.toJSON = (value) => field.toJSON?.call(original, value)
  }
  if (field.fromJSON) {
    wrappedState.fromJSON = (config, value, state) =>
      field.fromJSON?.call(original, config, value, state)
  }
  return wrappedState
}

function wrapFilterTransaction(
  filter: FilterTransaction,
  { original, store, options, hooks }: PluginInstrumentation
): FilterTransaction {
  return (transaction, state) => {
    let outcome: 'accepted' | 'rejected' | 'error' = 'error'
    let error: unknown
    try {
      const accepted = hooks.measure('filterTransaction', () =>
        filter.call(original, transaction, state)
      )
      outcome = accepted ? 'accepted' : 'rejected'
      return accepted
    } catch (caught) {
      error = caught
      throw caught
    } finally {
      if (isInstrumentationActive(options)) {
        const observation: Parameters<DevtoolsStore['observeFilter']>[0] = {
          instanceId: options.instanceId,
          pluginKey: hooks.pluginKey,
          pluginLabel: hooks.pluginLabel,
          transaction,
          outcome
        }
        if (options.sessionId !== undefined) observation.sessionId = options.sessionId
        if (outcome === 'error') observation.error = error
        store.observeFilter(observation)
      }
    }
  }
}

function wrapAppendTransaction(
  append: AppendTransaction,
  { original, store, options, hooks }: PluginInstrumentation
): AppendTransaction {
  return (transactions, oldState, newState) => {
    let appended: ReturnType<AppendTransaction>
    let didThrow = true
    let error: unknown
    try {
      appended = hooks.measure('appendTransaction', () =>
        append.call(original, transactions, oldState, newState)
      )
      didThrow = false
      return appended
    } catch (caught) {
      error = caught
      throw caught
    } finally {
      if (isInstrumentationActive(options)) {
        const observation: Parameters<DevtoolsStore['observeAppend']>[0] = {
          instanceId: options.instanceId,
          pluginKey: hooks.pluginKey,
          pluginLabel: hooks.pluginLabel,
          transactions,
          appended,
          didThrow
        }
        if (options.sessionId !== undefined) observation.sessionId = options.sessionId
        if (didThrow) observation.error = error
        store.observeAppend(observation)
      }
    }
  }
}

function wrapPluginView(
  createView: CreatePluginView,
  { original, hooks: { measure } }: PluginInstrumentation
): CreatePluginView {
  return (view) =>
    measure('view.create', () => {
      const pluginView = createView.call(original, view)
      const wrappedView: PluginView = {}
      if (pluginView.update) {
        wrappedView.update = (nextView, previousState) =>
          measure('view.update', () => pluginView.update?.call(pluginView, nextView, previousState))
      }
      if (pluginView.destroy) {
        wrappedView.destroy = () =>
          measure('view.destroy', () => pluginView.destroy?.call(pluginView))
      }
      return wrappedView
    })
}

function wrapSpec(instrumentation: PluginInstrumentation): PluginSpec<unknown> {
  const { original, hooks } = instrumentation
  const spec = original.spec as PluginSpec<unknown>
  const wrappedSpec: PluginSpec<unknown> = { ...spec }
  if (spec.state) wrappedSpec.state = wrapStateField(spec.state, instrumentation)
  if (spec.filterTransaction) {
    wrappedSpec.filterTransaction = wrapFilterTransaction(spec.filterTransaction, instrumentation)
  }
  if (spec.appendTransaction) {
    wrappedSpec.appendTransaction = wrapAppendTransaction(spec.appendTransaction, instrumentation)
  }
  if (spec.props) wrappedSpec.props = wrapProps(spec.props as EditorProps<Plugin>, hooks, original)
  if (spec.view) wrappedSpec.view = wrapPluginView(spec.view, instrumentation)
  return wrappedSpec
}

function createFacadeKeepingGeneratedStateKey(
  wrappedSpec: PluginSpec<unknown>,
  original: Plugin
): Plugin {
  const facade = new Plugin(wrappedSpec)
  if (!wrappedSpec.key) {
    ;(facade as unknown as { key: string }).key = runtimePluginKey(original)
  }
  Object.setPrototypeOf(facade, Object.getPrototypeOf(original))
  return facade
}

function createPluginProxy(facade: Plugin, original: Plugin): Plugin {
  const bindings = new Map<PropertyKey, { source: LooseFunction; bound: LooseFunction }>()
  return new Proxy(facade, {
    get(target, property) {
      if (Object.hasOwn(target, property)) return Reflect.get(target, property, target)
      const value: unknown = Reflect.get(original, property, original)
      if (typeof value !== 'function' || property === 'constructor') return value
      const cached = bindings.get(property)
      if (cached?.source === value) return cached.bound
      const source = value as LooseFunction
      const bound = source.bind(original)
      bindings.set(property, { source, bound })
      return bound
    },
    set(target, property, value) {
      const receiver = Object.hasOwn(target, property) ? target : original
      return Reflect.set(receiver, property, value, receiver)
    },
    has(target, property) {
      return Reflect.has(target, property) || Reflect.has(original, property)
    },
    ownKeys(target) {
      const keys = Reflect.ownKeys(target)
      return Reflect.isExtensible(target)
        ? [...new Set([...keys, ...Reflect.ownKeys(original)])]
        : keys
    },
    getOwnPropertyDescriptor(target, property) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
      if (descriptor || !Reflect.isExtensible(target)) return descriptor
      const originalDescriptor = Reflect.getOwnPropertyDescriptor(original, property)
      return originalDescriptor ? { ...originalDescriptor, configurable: true } : undefined
    }
  })
}

function pruneCollectedWrappers(bySession: Map<string, WeakRef<Plugin>>): void {
  for (const [key, reference] of bySession) {
    if (!reference.deref()) bySession.delete(key)
  }
}

function rememberInstrumentedPlugin({
  original,
  store,
  cacheKey,
  wrapped
}: {
  original: Plugin
  store: DevtoolsStore
  cacheKey: string
  wrapped: Plugin
}): void {
  const byStore = instrumentedPlugins.get(original) ?? new WeakMap()
  const bySession = byStore.get(store) ?? new Map()
  pruneCollectedWrappers(bySession)
  bySession.set(cacheKey, new WeakRef(wrapped))
  byStore.set(store, bySession)
  instrumentedPlugins.set(original, byStore)
}

function wrapPlugin(plugin: Plugin, index: number, options: InstrumentPluginsOptions): Plugin {
  const store = options.store ?? prosemirrorDevtoolsStore
  const metadata = instrumentedPluginMetadata.get(plugin)
  const original = metadata?.original ?? plugin
  const pluginLabel =
    options.getPluginLabel?.(original, index) ?? defaultPluginLabel(original, index)
  if (metadata && isInstrumentedFor(metadata, { options, store, pluginLabel })) return plugin
  const cacheKey = compositeKey([
    options.instanceId,
    options.sessionId,
    pluginLabel,
    diagnosticsIdFor(options.diagnostics)
  ])
  const cachedPlugin = instrumentedPlugins.get(original)?.get(store)?.get(cacheKey)?.deref()
  if (cachedPlugin && instrumentedPluginMetadata.get(cachedPlugin)?.isActive === options.isActive) {
    return cachedPlugin
  }

  const hooks = createPluginHooks(options, runtimePluginKey(original), pluginLabel)
  const wrappedSpec = wrapSpec({ original, store, options, hooks })
  const wrapped = createPluginProxy(
    createFacadeKeepingGeneratedStateKey(wrappedSpec, original),
    original
  )
  rememberInstrumentedPlugin({ original, store, cacheKey, wrapped })
  instrumentedPluginMetadata.set(wrapped, {
    original,
    instanceId: options.instanceId,
    sessionId: options.sessionId,
    pluginLabel,
    isActive: options.isActive,
    store,
    diagnostics: options.diagnostics
  })
  return wrapped
}

/**
 * Returns semantically equivalent plugins whose public lifecycle hooks are timed.
 * Call this before EditorState.create and do not include the originals as well.
 */
export function instrumentProseMirrorPlugins(
  plugins: readonly Plugin[],
  options: InstrumentPluginsOptions
): Plugin[] {
  const wrapped = plugins.map((plugin, index) => wrapPlugin(plugin, index, options))
  getDiagnosticsRecorder(options.diagnostics)?.registerInstrumentedPlugins(wrapped.length)
  return wrapped
}

/**
 * Returns node view constructors that are timed and recorded like a plugin's `props.nodeViews`,
 * for node views passed to the EditorView directly. `source` names them in the Rendering panel.
 */
export function instrumentProseMirrorNodeViews<T extends NonNullable<EditorProps['nodeViews']>>(
  nodeViews: T,
  options: Omit<InstrumentPluginsOptions, 'getPluginLabel'>,
  source: { key: string; label: string }
): T {
  return wrapNodeViewFactories(nodeViews, createPluginHooks(options, source.key, source.label))
}
