import type { ProseMirrorDevtoolsPanelProps } from '../panel/panel.types'
import type {
  CreateProseMirrorDevtoolsPluginOptions,
  ProseMirrorDevtoolsAdapterPanelProps,
  ProseMirrorDevtoolsPanelInit,
  ResolvedProseMirrorDevtoolsAdapterPanelProps,
  ResolvedProseMirrorDevtoolsPluginMetadata
} from './types'

export function resolveProseMirrorDevtoolsPanelInit(
  source: ProseMirrorDevtoolsPanelInit | undefined
): ProseMirrorDevtoolsPanelInit {
  const panel: ProseMirrorDevtoolsPanelInit = {}
  if (!source) return panel
  if (source.store !== undefined) panel.store = source.store
  if (source.defaultTab !== undefined) panel.defaultTab = source.defaultTab
  if (source.defaultPanel !== undefined) panel.defaultPanel = source.defaultPanel
  if (source.activePanel !== undefined) panel.activePanel = source.activePanel
  if (source.onActivePanelChange !== undefined) {
    panel.onActivePanelChange = source.onActivePanelChange
  }
  if (source.extensions !== undefined) panel.extensions = source.extensions
  if (source.performanceFrameBudgetMs !== undefined) {
    panel.performanceFrameBudgetMs = source.performanceFrameBudgetMs
  }
  if (source.performanceDetailThresholdMs !== undefined) {
    panel.performanceDetailThresholdMs = source.performanceDetailThresholdMs
  }
  return panel
}

export function resolveProseMirrorDevtoolsPluginMetadata(
  options: CreateProseMirrorDevtoolsPluginOptions
): ResolvedProseMirrorDevtoolsPluginMetadata {
  return {
    id: options.id ?? 'prosemirror-inspector',
    name: options.name ?? 'ProseMirror Inspector',
    defaultOpen: options.defaultOpen ?? false
  }
}

export function resolveProseMirrorDevtoolsAdapterPanelProps(
  ...sources: readonly (ProseMirrorDevtoolsAdapterPanelProps | undefined)[]
): ResolvedProseMirrorDevtoolsAdapterPanelProps {
  const result: ResolvedProseMirrorDevtoolsAdapterPanelProps = {
    devtoolsOpen: true,
    theme: 'dark'
  }

  for (const source of sources) {
    if (!source) continue
    Object.assign(result, resolveProseMirrorDevtoolsPanelInit(source))
    if (source.theme !== undefined) result.theme = source.theme
    if (source.devtoolsOpen !== undefined) result.devtoolsOpen = source.devtoolsOpen
  }
  return result
}

function equalPanelInit(
  previous: ProseMirrorDevtoolsPanelInit,
  next: ProseMirrorDevtoolsPanelInit
): boolean {
  return (
    previous.store === next.store &&
    previous.defaultTab === next.defaultTab &&
    previous.defaultPanel === next.defaultPanel &&
    previous.activePanel === next.activePanel &&
    previous.onActivePanelChange === next.onActivePanelChange &&
    previous.extensions === next.extensions &&
    previous.performanceFrameBudgetMs === next.performanceFrameBudgetMs &&
    previous.performanceDetailThresholdMs === next.performanceDetailThresholdMs
  )
}

export function equalProseMirrorDevtoolsAdapterPanelProps(
  previous: ResolvedProseMirrorDevtoolsAdapterPanelProps,
  next: ResolvedProseMirrorDevtoolsAdapterPanelProps
): boolean {
  return (
    previous.theme === next.theme &&
    previous.devtoolsOpen === next.devtoolsOpen &&
    equalPanelInit(previous, next)
  )
}

export function equalPanelProps(
  previous: ProseMirrorDevtoolsPanelProps | null,
  next: ProseMirrorDevtoolsPanelProps | null
): boolean {
  if (!previous || !next) return previous === next
  return (
    previous.className === next.className &&
    previous.style === next.style &&
    previous.theme === next.theme &&
    previous.styleTarget === next.styleTarget &&
    previous.embedded === next.embedded &&
    equalPanelInit(previous, next)
  )
}

export function resolveProseMirrorDevtoolsPanelProps(
  element: HTMLElement,
  ...sources: readonly (ProseMirrorDevtoolsAdapterPanelProps | undefined)[]
): ProseMirrorDevtoolsPanelProps | null {
  const { devtoolsOpen, ...panel } = resolveProseMirrorDevtoolsAdapterPanelProps(...sources)
  return devtoolsOpen ? { ...panel, embedded: true, styleTarget: element.ownerDocument } : null
}
