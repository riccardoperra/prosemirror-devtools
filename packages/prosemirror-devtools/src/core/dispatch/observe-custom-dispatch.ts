import type { EditorState, Transaction } from 'prosemirror-state'
import type { DirectEditorProps, EditorView } from 'prosemirror-view'

import { monotonicNow } from '../store/transaction-measurement'
import { shadowMethod, type RestoreMethod } from './shadow-method'

/** Timing for one outermost call to a state-application or view-update method. */
export type PhaseInvocation = Readonly<{
  /** Monotonic timestamp captured immediately before the method call. */
  startedAt: number
  /** Elapsed time in milliseconds, clamped to zero if the clock moves backwards. */
  duration: number
}>

/** Information that could be observed while a synchronous custom dispatcher ran. */
export type CustomDispatchObservation = Readonly<{
  /** Calls that applied transactions to an EditorState. */
  applyTimings: readonly PhaseInvocation[]
  /** Successful or failed attempts to update the EditorView. */
  viewUpdateTimings: readonly PhaseInvocation[]
  /**
   * Transactions produced by the root `applyTransaction` call when its resulting state was
   * successfully committed to the view. `undefined` means that commitment could not be proven.
   */
  appliedTransactions: readonly Transaction[] | undefined
}>

class OutermostCallTimer {
  readonly timings: PhaseInvocation[] = []
  #depth = 0

  measure<T>(call: () => T, onOutermostSettled?: (succeeded: boolean) => void): T {
    const outermost = this.#depth === 0
    const startedAt = monotonicNow()
    this.#depth += 1
    let succeeded = false
    try {
      const result = call()
      succeeded = true
      return result
    } finally {
      this.#depth -= 1
      if (outermost) {
        this.timings.push({ startedAt, duration: Math.max(0, monotonicNow() - startedAt) })
        onOutermostSettled?.(succeeded)
      }
    }
  }
}

type CustomDispatchContext = {
  rootTransaction: Transaction
  beforeState: EditorState
  apply: OutermostCallTimer
  viewUpdate: OutermostCallTimer
  rootResult: ReturnType<EditorState['applyTransaction']> | null
  statesUpdatedWithoutThrowing: WeakSet<EditorState>
  observation: CustomDispatchObservation | null
}

/**
 * Observes the public state/view methods used by synchronous custom dispatchers.
 *
 * A custom dispatcher is opaque to the devtools: it may call either `apply` or
 * `applyTransaction`, may update the view through `updateState` or `update`, and may discard the
 * state it computed. The observer temporarily shadows those public methods to measure work and
 * only reports applied transactions when it can prove that the root result reached the view.
 * Deferred work that runs after `finish` is intentionally not observed.
 */
export function createCustomDispatchObserver(
  view: EditorView,
  getModelState?: () => EditorState
): Readonly<{
  begin: (
    rootTransaction: Transaction,
    beforeState: EditorState
  ) => Readonly<{ finish: () => CustomDispatchObservation }>
}> {
  const dispatchStack: CustomDispatchContext[] = []
  let statesAlreadyPatched = new WeakSet<EditorState>()
  let stateRestorers: RestoreMethod[] = []
  let viewRestorers: RestoreMethod[] = []

  const currentDispatch = (): CustomDispatchContext | undefined => dispatchStack.at(-1)

  const patchState = (state: EditorState): void => {
    if (statesAlreadyPatched.has(state)) return
    statesAlreadyPatched.add(state)

    const originalApplyTransaction = state.applyTransaction
    const restoreApplyTransaction = shadowMethod(
      state,
      'applyTransaction',
      function observedApplyTransaction(this: EditorState, transaction: Transaction) {
        const dispatch = currentDispatch()
        if (!dispatch) return originalApplyTransaction.call(this, transaction)
        const result = dispatch.apply.measure(() =>
          originalApplyTransaction.call(this, transaction)
        )
        patchState(result.state)
        const isRootApplication =
          this === dispatch.beforeState && transaction === dispatch.rootTransaction
        if (isRootApplication) dispatch.rootResult = result
        return result
      }
    )
    if (!restoreApplyTransaction) return
    stateRestorers.push(restoreApplyTransaction)

    const originalApply = state.apply
    const restoreApply = shadowMethod(
      state,
      'apply',
      function delegateToObservedApplyTransaction(this: EditorState, transaction: Transaction) {
        return originalApply.call(this, transaction)
      }
    )
    if (restoreApply) stateRestorers.push(restoreApply)
  }

  const observeViewUpdate = <T>(
    dispatch: CustomDispatchContext,
    state: EditorState,
    update: () => T
  ): T =>
    dispatch.viewUpdate.measure(update, (succeeded) => {
      if (succeeded) dispatch.statesUpdatedWithoutThrowing.add(state)
    })

  const patchView = (): void => {
    const originalUpdateState = view.updateState
    const restoreUpdateState = shadowMethod(
      view,
      'updateState',
      function observedUpdateState(this: EditorView, state: EditorState) {
        const dispatch = currentDispatch()
        if (!dispatch) return originalUpdateState.call(this, state)
        patchState(state)
        return observeViewUpdate(dispatch, state, () => originalUpdateState.call(this, state))
      }
    )
    if (restoreUpdateState) viewRestorers.push(restoreUpdateState)

    const originalUpdate = view.update
    const restoreUpdate = shadowMethod(
      view,
      'update',
      function observedUpdate(this: EditorView, props: DirectEditorProps) {
        const dispatch = currentDispatch()
        if (!dispatch) return originalUpdate.call(this, props)
        patchState(props.state)
        return observeViewUpdate(dispatch, props.state, () => originalUpdate.call(this, props))
      }
    )
    if (restoreUpdate) viewRestorers.push(restoreUpdate)
  }

  const restoreMethods = (): void => {
    const restorersInInstallationOrder = [...viewRestorers, ...stateRestorers]
    for (const restore of restorersInInstallationOrder.reverse()) restore()
    statesAlreadyPatched = new WeakSet<EditorState>()
    stateRestorers = []
    viewRestorers = []
  }

  const rootResultIsCurrentState = (dispatch: CustomDispatchContext): boolean => {
    const rootState = dispatch.rootResult?.state
    if (!rootState) return false
    if (getModelState) return getModelState() === rootState
    return dispatch.statesUpdatedWithoutThrowing.has(rootState) && view.state === rootState
  }

  return {
    begin(rootTransaction, beforeState) {
      const dispatch: CustomDispatchContext = {
        rootTransaction,
        beforeState,
        apply: new OutermostCallTimer(),
        viewUpdate: new OutermostCallTimer(),
        rootResult: null,
        statesUpdatedWithoutThrowing: new WeakSet(),
        observation: null
      }
      const outermost = dispatchStack.length === 0
      dispatchStack.push(dispatch)
      if (outermost) patchView()
      patchState(beforeState)

      return {
        finish() {
          if (dispatch.observation) return dispatch.observation
          const rootTransactions = rootResultIsCurrentState(dispatch)
            ? dispatch.rootResult?.transactions
            : undefined
          dispatch.observation = {
            applyTimings: dispatch.apply.timings,
            viewUpdateTimings: dispatch.viewUpdate.timings,
            appliedTransactions: rootTransactions
          }

          const index = dispatchStack.lastIndexOf(dispatch)
          if (index >= 0) dispatchStack.splice(index, 1)
          if (dispatchStack.length === 0) restoreMethods()
          return dispatch.observation
        }
      }
    }
  }
}
