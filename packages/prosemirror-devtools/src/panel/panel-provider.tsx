import type { Node as ProseMirrorNode } from 'prosemirror-model'
import type { EditorView } from 'prosemirror-view'
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  from,
  onCleanup,
  useContext,
  untrack,
  type Accessor,
  type JSX
} from 'solid-js'

import type { DevtoolsDataAccess } from '../core/data-client'
import type {
  DevtoolsStore,
  DevtoolsTheme,
  RegisteredProseMirrorInstance,
  TransactionRecord
} from '../core/types'
import { createProseMirrorInspectionClient } from '../inspection/client'
import type {
  InspectionLimits,
  InspectionQuery,
  InspectionReadPoint,
  InspectionResult,
  InspectionTarget
} from '../inspection/types'
import type { DispatchPresenters } from './features/dispatch/read-dispatch-effects'
import { usePanelDocument } from './hooks/use-panel-document'
import { useResolvedTheme } from './hooks/use-resolved-theme'
import type { ResolvedPanelDefinition, ResolvedPanelGroup } from './panel-registry'
import type { PanelDensity } from './panel.types'
import { createHostDataAccess } from './store/host-data-access'

export type PanelInspectionMoment =
  | { kind: 'live' }
  | {
      kind: 'transaction'
      view: EditorView
      target: InspectionTarget | null
      sessionId: string
      id: number
      phase: 'before' | 'after'
    }

export type PanelInspectionPosition = Readonly<{
  doc: ProseMirrorNode
  pos: number
  isRoot: boolean
}>

export type PanelInspectionContext = Readonly<{
  instance: Accessor<RegisteredProseMirrorInstance | undefined>
  moment: Accessor<PanelInspectionMoment>
  transaction: Accessor<TransactionRecord | undefined>
  position: Accessor<PanelInspectionPosition | undefined>
  pluginKey: Accessor<string | undefined>
  eventId: Accessor<number | null>
  target: Accessor<InspectionTarget | undefined>
  readPoint: Accessor<InspectionResult<InspectionReadPoint> | undefined>
  read: (query: InspectionQuery, limits?: Partial<InspectionLimits>) => InspectionResult | undefined
  followLive: () => void
  selectTransaction: (request: {
    instanceId: string
    id: number
    panel?: string
    phase?: 'before' | 'after'
  }) => boolean
  selectPosition: (position: PanelInspectionPosition) => void
  selectPlugin: (key: string) => void
  selectEvent: (id: number | null) => void
}>

type PanelNavigation = Readonly<{
  activePanel: Accessor<string>
  groups: Accessor<readonly ResolvedPanelGroup[]>
  panels: Accessor<readonly ResolvedPanelDefinition[]>
  selectPanel: (panelId: string) => void
}>

type PanelAppearance = Readonly<{
  themeChoice: Accessor<DevtoolsTheme>
  resolvedTheme: Accessor<'light' | 'dark'>
  density: Accessor<PanelDensity>
  cycleTheme: () => void
}>

type PanelMeta = Readonly<{
  ownerDocument: Accessor<Document>
  panelId: string
  tabPanelId: string
  tabId: (panelId: string) => string
  groupTabId: (groupId: string) => string
}>

type PanelContextValue = Readonly<{
  data: DevtoolsDataAccess
  navigation: PanelNavigation
  appearance: PanelAppearance
  meta: PanelMeta
  inspection: PanelInspectionContext
  dispatchPresenters: Accessor<DispatchPresenters | undefined>
}>

const PanelContext = createContext<PanelContextValue>()

function nextTheme(theme: DevtoolsTheme): DevtoolsTheme {
  if (theme === 'system') return 'light'
  if (theme === 'light') return 'dark'
  return 'system'
}

function encodePanelId(panelId: string): string {
  try {
    return encodeURIComponent(panelId)
  } catch {
    return Array.from(
      { length: panelId.length },
      (_, index) => `%u${panelId.charCodeAt(index).toString(16).padStart(4, '0')}`
    ).join('')
  }
}

export interface PanelProviderProps {
  store: DevtoolsStore
  theme: DevtoolsTheme
  defaultPanel: string
  activePanel: string | undefined
  onActivePanelChange: ((panelId: string) => void) | undefined
  groups: readonly ResolvedPanelGroup[]
  dispatchPresenters?: DispatchPresenters
  styleTarget: Document | undefined
  children: JSX.Element
}

function useNavigation(props: PanelProviderProps): PanelNavigation {
  const [uncontrolledActivePanel, setUncontrolledActivePanel] = createSignal(
    untrack(() => props.defaultPanel)
  )
  const panels = createMemo(() => props.groups.flatMap((group) => group.panels))
  const activePanel = createMemo(() => {
    const requested = props.activePanel ?? uncontrolledActivePanel()
    return panels().some(({ id }) => id === requested) ? requested : (panels()[0]?.id ?? '')
  })
  const selectPanel = (nextPanelId: string): void => {
    if (!panels().some(({ id }) => id === nextPanelId)) {
      throw new Error(`Cannot select unknown devtools panel "${nextPanelId}".`)
    }
    if (props.activePanel === undefined) setUncontrolledActivePanel(nextPanelId)
    props.onActivePanelChange?.(nextPanelId)
  }

  return {
    activePanel,
    groups: () => props.groups,
    panels,
    selectPanel
  }
}

export function PanelProvider(props: PanelProviderProps): JSX.Element {
  const navigation = useNavigation(props)
  const { selectPanel } = navigation
  const panelId = createUniqueId()
  const ownerDocument = usePanelDocument(() => props.styleTarget)
  const appearance = useAppearance(props, ownerDocument)
  const store = untrack(() => props.store)
  const dataAccess = createHostDataAccess(store)
  onCleanup(dataAccess.dispose)
  const instance = from(
    (setValue) =>
      dataAccess.data.activeInstance.subscribe(() =>
        setValue(() => dataAccess.data.activeInstance())
      ),
    dataAccess.data.activeInstance()
  )
  const [moment, setMoment] = createSignal<PanelInspectionMoment>({ kind: 'live' })
  const [position, setPosition] = createSignal<PanelInspectionPosition>()
  const [pluginKey, setPluginKey] = createSignal<string>()
  const [eventId, setEventId] = createSignal<number | null>(null)
  createEffect<string | undefined>((previousId) => {
    const currentId = instance()?.id
    if (currentId !== previousId) {
      setMoment({ kind: 'live' })
      setPosition(undefined)
      setPluginKey(undefined)
      setEventId(null)
    }
    return currentId
  })
  const transaction = createMemo(() => {
    const current = instance()
    const point = moment()
    if (!current) return undefined
    if (point.kind === 'live') return current.transactions.at(-1)
    if (
      current.view !== point.view ||
      (point.target && point.target.generation !== current.inspection?.target.generation)
    )
      return undefined
    return current.transactions.find(
      (record) => record.id === point.id && record.sessionId === point.sessionId
    )
  })
  const client = createProseMirrorInspectionClient({ store })
  const target = createMemo(() => {
    const point = moment()
    return point.kind === 'transaction'
      ? (point.target ?? undefined)
      : instance()?.inspection?.target
  })
  const [queryRevision, setQueryRevision] = createSignal(0)
  createEffect(() => {
    const selected = target()
    if (selected)
      onCleanup(
        client.subscribe({ target: selected }, () => setQueryRevision((revision) => revision + 1))
      )
  })
  const readPoint = createMemo(() => {
    const selected = target()
    const current = moment()
    if (!selected) return undefined
    if (current.kind === 'live') {
      queryRevision()
    } else {
      transaction()
    }
    return client.pin({
      target: selected,
      at:
        current.kind === 'live'
          ? { kind: 'current' }
          : { kind: 'transaction', id: current.id, phase: current.phase }
    })
  })

  const meta: PanelMeta = {
    ownerDocument,
    panelId,
    tabPanelId: `${panelId}-tabpanel`,
    tabId: (nextPanelId) => `${panelId}-tab-${encodePanelId(nextPanelId)}`,
    groupTabId: (groupId) => `${panelId}-group-${encodePanelId(groupId)}`
  }
  const inspection: PanelInspectionContext = {
    instance,
    moment,
    transaction,
    position,
    pluginKey,
    eventId,
    target,
    readPoint,
    read(query, limits) {
      const pinned = readPoint()
      if (!pinned) return undefined
      if (pinned.kind !== 'available') return pinned
      const request = { point: pinned.value, query }
      return client.read(limits ? { ...request, limits } : request)
    },
    followLive: () => setMoment({ kind: 'live' }),
    selectTransaction(request) {
      const target = dataAccess.data.instance(request.instanceId)()
      const record = target?.transactions.find(({ id }) => id === request.id)
      if (!target || !record) return false
      dataAccess.actions.setActiveInstance(request.instanceId)
      setMoment({
        kind: 'transaction',
        view: target.view,
        target: target.inspection?.target ?? null,
        sessionId: record.sessionId,
        id: record.id,
        phase: request.phase ?? 'after'
      })
      setPosition(undefined)
      if (request.panel) selectPanel(request.panel)
      return true
    },
    selectPosition(next) {
      if (!Number.isInteger(next.pos) || next.pos < 0 || next.pos > next.doc.content.size) return
      setPosition(next)
    },
    selectPlugin(key) {
      setPluginKey(key)
      selectPanel('plugins')
    },
    selectEvent: setEventId
  }
  const context: PanelContextValue = {
    data: dataAccess,
    navigation,
    appearance,
    meta,
    inspection,
    dispatchPresenters: () => props.dispatchPresenters
  }

  return <PanelContext.Provider value={context}>{props.children}</PanelContext.Provider>
}

export function useOptionalPanelContext(): PanelContextValue | undefined {
  return useContext(PanelContext)
}

function usePanelContext(): PanelContextValue {
  const value = useOptionalPanelContext()
  if (value === undefined) {
    throw new Error('Panel components must be rendered inside PanelProvider.')
  }
  return value
}

export function usePanelDataAccess(): DevtoolsDataAccess {
  return usePanelContext().data
}

export function usePanelNavigation(): PanelNavigation {
  return usePanelContext().navigation
}

export function usePanelAppearance(): PanelAppearance {
  return usePanelContext().appearance
}

export function usePanelMeta(): PanelMeta {
  return usePanelContext().meta
}

export function usePanelInspection(): PanelInspectionContext {
  return usePanelContext().inspection
}

export function useOptionalPanelInspection(): PanelInspectionContext | undefined {
  return useContext(PanelContext)?.inspection
}

function useAppearance(
  props: PanelProviderProps,
  ownerDocument: Accessor<Document>
): PanelAppearance {
  const initialTheme = untrack(() => props.theme)
  const [themePreference, setThemePreference] = createSignal({
    source: initialTheme,
    value: initialTheme
  })
  const density = (): PanelDensity => 'comfortable'
  const themeChoice = createMemo(() => {
    const preference = themePreference()
    return preference.source === props.theme ? preference.value : props.theme
  })
  const resolvedTheme = useResolvedTheme(themeChoice, ownerDocument)
  const cycleTheme = (): void => {
    setThemePreference((current) => {
      const value = current.source === props.theme ? current.value : props.theme
      return { source: props.theme, value: nextTheme(value) }
    })
  }
  return { themeChoice, resolvedTheme, density, cycleTheme }
}
