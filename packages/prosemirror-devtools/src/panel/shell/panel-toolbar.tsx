import { fieldStyleProps } from '@codeui/styles/field'
import { createEffect, createMemo, createSignal, For, onCleanup, Show, type JSX } from 'solid-js'

import { startNodePicker } from '../features/inspector/node-picker'
import {
  usePanelAppearance,
  usePanelDataAccess,
  usePanelInspection,
  usePanelNavigation
} from '../panel-provider'
import { useActiveInstanceId, useInstanceDescriptors } from '../store/selectors'
import { cx } from '../styles'
import { iconAction, pickerAction } from '../ui/controls'
import { Icon } from '../ui/icon'

import navigationStyles from './navigation.module.css'

export interface PanelToolbarProps {
  embedded: boolean
}

type PickerState = { kind: 'idle' } | { kind: 'picking'; instanceId: string }

const IDLE: PickerState = { kind: 'idle' }
const instanceField = fieldStyleProps({
  variant: 'inline',
  size: 'sm',
  class: cx(navigationStyles.pmInstanceSelect)
})

function NodePickerButton(): JSX.Element {
  const inspection = usePanelInspection()
  const navigation = usePanelNavigation()
  const [picker, setPicker] = createSignal<PickerState>(IDLE)
  const activeId = createMemo(() => inspection.instance()?.id)
  const liveView = createMemo(() =>
    inspection.moment().kind === 'live' ? inspection.instance()?.view : undefined
  )

  createEffect(() => {
    const current = picker()
    if (current.kind !== 'picking') return
    const view = liveView()
    if (!view || view.isDestroyed || activeId() !== current.instanceId) {
      setPicker(IDLE)
      return
    }
    onCleanup(
      startNodePicker(view, {
        onPick(pos, isRoot) {
          setPicker(IDLE)
          inspection.selectPosition({ doc: view.state.doc, pos, isRoot })
          if (navigation.panels().some(({ id }) => id === 'state')) navigation.selectPanel('state')
        },
        onCancel: () => setPicker(IDLE)
      })
    )
  })

  const toggle = (): void => {
    const instanceId = activeId()
    setPicker(
      picker().kind === 'idle' && instanceId && liveView() ? { kind: 'picking', instanceId } : IDLE
    )
  }

  const appearance = () => (picker().kind === 'picking' ? pickerAction : iconAction)
  return (
    <button
      aria-label="Pick a node in the editor"
      aria-pressed={picker().kind === 'picking'}
      {...appearance()}
      disabled={!liveView()}
      onClick={toggle}
      aria-description="Press Escape to cancel."
      data-pm-hint={
        picker().kind === 'picking' ? 'Stop picking (Esc)' : 'Pick a node in the editor'
      }
      type="button"
    >
      <Icon name="inspect" />
    </button>
  )
}

export function PanelToolbar(props: PanelToolbarProps): JSX.Element {
  const { actions } = usePanelDataAccess()
  const activeInstanceId = useActiveInstanceId()
  const instances = useInstanceDescriptors()
  const options = createMemo(() => {
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const { label } of instances()) {
      if (seen.has(label)) duplicates.add(label)
      seen.add(label)
    }
    return instances().map(({ id, label }) => ({
      id,
      label: duplicates.has(label) ? `${label} (${id})` : label
    }))
  })
  const activeLabel = createMemo(() => options().find(({ id }) => id === activeInstanceId())?.label)

  return (
    <div class={navigationStyles.pmToolbar}>
      <div class={navigationStyles.pmInstance}>
        <select
          aria-label="Active ProseMirror instance"
          {...instanceField}
          disabled={options().length === 0}
          onChange={(event) => actions.setActiveInstance(event.currentTarget.value)}
          title={activeLabel()}
        >
          <Show when={options().length > 0} fallback={<option value="">No instances</option>}>
            <For each={options()}>
              {(item) => (
                <option value={item.id} selected={activeInstanceId() === item.id}>
                  {item.label}
                </option>
              )}
            </For>
          </Show>
        </select>
        <span class={navigationStyles.pmInstanceMark} aria-hidden="true">
          <Show when={!props.embedded}>
            <Icon name="logo" />
          </Show>
          <Show when={activeInstanceId()}>
            <span class={navigationStyles.pmLive} />
          </Show>
        </span>
        <Icon name="chevronDown" />
      </div>
      <NodePickerButton />
      <Show when={!props.embedded}>
        <ThemeButton />
      </Show>
    </div>
  )
}

function ThemeButton(): JSX.Element {
  const appearance = usePanelAppearance()
  return (
    <button
      aria-label="Cycle color theme"
      {...iconAction}
      onClick={appearance.cycleTheme}
      aria-description={`Current theme: ${appearance.themeChoice()}`}
      data-pm-hint={`Theme: ${appearance.themeChoice()}`}
      type="button"
    >
      <Icon name={appearance.resolvedTheme() === 'dark' ? 'moon' : 'sun'} />
    </button>
  )
}
