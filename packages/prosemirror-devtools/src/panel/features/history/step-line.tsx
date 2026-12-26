import { Show, type JSX } from 'solid-js'

import type { DispatchHeadline, StepSummary } from './summarize-dispatch'

import fieldStyles from '../../ui/field.module.css'

/** A step in words. Inline, so a row can truncate it with an ellipsis. */
export function StepLine(props: { step: StepSummary }): JSX.Element {
  return (
    <span class={fieldStyles.pmStepLine}>
      <span class={fieldStyles.pmStepAction}>{props.step.action}</span>
      <Show when={props.step.subject}>
        {(subject) => (
          <>
            {' '}
            <span class={fieldStyles.pmStepSubject}>{subject()}</span>
          </>
        )}
      </Show>
      <Show when={props.step.at}>
        {(at) => (
          <>
            {' '}
            <span class={fieldStyles.pmStepAt}>{at()}</span>
          </>
        )}
      </Show>
    </span>
  )
}

export function DispatchHeadlineText(props: { headline: DispatchHeadline }): JSX.Element {
  return (
    <>
      <Show
        when={props.headline.step}
        fallback={
          <span class={fieldStyles.pmStepLine}>
            <span class={fieldStyles.pmStepAction}>{props.headline.title}</span>
          </span>
        }
      >
        {(step) => <StepLine step={step()} />}
      </Show>
      <Show when={props.headline.more > 0}>
        {' '}
        <span class={fieldStyles.pmStepAt}>+{props.headline.more} more</span>
      </Show>
    </>
  )
}
