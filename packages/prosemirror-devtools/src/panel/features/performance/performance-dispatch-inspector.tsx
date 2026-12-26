import type { JSX } from 'solid-js'

import type { RegisteredProseMirrorInstance, TransactionRecord } from '../../../core/types'
import { ResizableSplit } from '../../ui/resizable-split'
import { DispatchInspector } from '../dispatch/dispatch-inspector'
import { DispatchCostBreakdown } from './dispatch-cost/dispatch-cost-breakdown'

export interface PerformanceDispatchInspectorProps {
  instance: RegisteredProseMirrorInstance
  record: TransactionRecord
}

export function PerformanceDispatchInspector(
  props: PerformanceDispatchInspectorProps
): JSX.Element {
  return (
    <DispatchInspector.Root instance={props.instance} record={props.record}>
      <DispatchInspector.Header />
      <DispatchInspector.Metrics />
      <ResizableSplit label="Dispatch cost width" layout="comparison">
        <section aria-label="Dispatch cost">
          <DispatchCostBreakdown record={props.record} />
        </section>
        <DispatchInspector.TransactionDetails />
      </ResizableSplit>
    </DispatchInspector.Root>
  )
}
