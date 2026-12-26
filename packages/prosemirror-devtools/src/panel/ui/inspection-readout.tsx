import { createMemo, Show, type JSX } from 'solid-js'

import type { InspectionResult } from '../../inspection/types'
import { JsonTree } from '../json-tree'
import { Badge } from './badge'
import * as ui from './layout'

import panelStyles from '../panel.module.css'
import dataStyles from './data.module.css'

export function InspectionReadout(props: { result: InspectionResult; label: string }): JSX.Element {
  const available = createMemo(() => {
    const result = props.result
    return result.kind === 'available' ? { value: result.value } : undefined
  })
  const unavailableReason = (): string => {
    const result = props.result
    return result.kind === 'available' ? '' : result.reason
  }

  return (
    <section aria-label={props.label} {...ui.group}>
      <div {...ui.sectionHeading}>
        <span {...ui.sectionTitle}>{props.label}</span>
        <Badge tone={props.result.kind === 'available' ? 'success' : 'warning'}>
          {props.result.kind}
        </Badge>
        <Badge tone={props.result.coverage.complete ? undefined : 'warning'}>
          {props.result.coverage.complete ? 'Complete coverage' : 'Partial coverage'}
        </Badge>
        <Show when={props.result.coverage.truncated}>
          <Badge tone="warning">Truncated</Badge>
        </Show>
      </div>
      <Show
        when={available()}
        fallback={
          <p role="status" class={panelStyles.pmSectionNote}>
            {unavailableReason()}
          </p>
        }
      >
        {(data) => <JsonTree defaultExpandedDepth={2} value={data().value} />}
      </Show>
      <details class={dataStyles.pmDisclosure} aria-label={`${props.label} coverage`}>
        <summary>Coverage and read point</summary>
        <JsonTree
          defaultExpandedDepth={2}
          value={{
            target: props.result.target,
            point: props.result.point,
            coverage: props.result.coverage
          }}
        />
      </details>
    </section>
  )
}
