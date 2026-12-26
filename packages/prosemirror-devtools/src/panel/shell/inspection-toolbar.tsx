import { Show, type JSX } from 'solid-js'

import { usePanelInspection } from '../panel-provider'
import { Badge } from '../ui/badge'
import { action } from '../ui/controls'
import { ViewSwitch } from '../ui/view-switch'

import contextStyles from '../features/inspector/context.module.css'

export function InspectionToolbar(): JSX.Element {
  const inspection = usePanelInspection()
  const historical = () => {
    const moment = inspection.moment()
    return inspection.instance() && moment.kind === 'transaction' ? moment : undefined
  }

  return (
    <Show when={historical()}>
      {(moment) => (
        <div class={contextStyles.pmInspectionToolbar} aria-label="Inspection context">
          <Badge tone={inspection.transaction() ? 'info' : 'warning'}>
            Dispatch #{moment().id} · {moment().phase}
          </Badge>
          <Show when={!inspection.transaction()}>
            <span role="status">This dispatch is unavailable in the current editor session.</span>
          </Show>
          <ViewSwitch
            disabled={!inspection.transaction()}
            label="Historical dispatch phase"
            onChange={(phase) =>
              inspection.selectTransaction({
                instanceId: moment().target?.editorId ?? inspection.instance()?.id ?? '',
                id: moment().id,
                phase
              })
            }
            options={[
              { value: 'before', label: 'Before dispatch' },
              { value: 'after', label: 'After dispatch' }
            ]}
            value={moment().phase}
          />
          <button type="button" {...action} onClick={inspection.followLive}>
            Follow live
          </button>
        </div>
      )}
    </Show>
  )
}
