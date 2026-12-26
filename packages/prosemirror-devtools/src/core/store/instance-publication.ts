import { reportInspectorFailure } from '../report-failure'
import type {
  DevtoolsDispatchEvent,
  DevtoolsDispatchListener,
  DevtoolsInstanceDescriptor,
  DevtoolsSnapshot,
  DevtoolsStoreReader,
  RegisteredProseMirrorInstance
} from '../types'
import type { InstanceEntry } from './instance-entry'
import { createSignalScheduler, createStoreSignal, type StoreSignal } from './signal'

export interface QueuedDispatch {
  sequence: number
  event: DevtoolsDispatchEvent
}

export interface InstancePublication extends Omit<DevtoolsStoreReader, 'sourceId'> {
  publishRecordedUpdate(entry: InstanceEntry, dispatch?: QueuedDispatch): void
  publishNow(changes?: {
    instanceId?: string
    descriptorsChanged?: boolean
    activeInstanceChanged?: boolean
  }): void
  beginBatch(): () => void
  deferToMicrotask(): void
}

const EMPTY_SNAPSHOT: DevtoolsSnapshot = {
  activeInstanceId: null,
  instances: [],
  version: 0
}

function notifyDispatch(
  listeners: ReadonlySet<DevtoolsDispatchListener>,
  events: readonly DevtoolsDispatchEvent[]
): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener(events)
    } catch (error) {
      reportInspectorFailure('Dispatch subscriber failed', error)
    }
  }
}

export function createInstancePublication({
  instances,
  readActiveInstanceId
}: {
  instances: ReadonlyMap<string, InstanceEntry>
  readActiveInstanceId: () => string | null
}): InstancePublication {
  const scheduler = createSignalScheduler()
  const snapshot = createStoreSignal<DevtoolsSnapshot>(EMPTY_SNAPSHOT, scheduler)
  const activeInstance = createStoreSignal<string | null>(null, scheduler)
  const descriptors = createStoreSignal<readonly DevtoolsInstanceDescriptor[]>([], scheduler)
  const stableInstanceSignals = new Map<
    string,
    StoreSignal<RegisteredProseMirrorInstance | undefined>
  >()
  const dispatchListeners = new Set<DevtoolsDispatchListener>()
  const dispatchesInCompletionOrder: QueuedDispatch[] = []
  let version = 0

  const instanceSignal = (id: string): StoreSignal<RegisteredProseMirrorInstance | undefined> => {
    const existing = stableInstanceSignals.get(id)
    if (existing) return existing
    const signal = createStoreSignal(instances.get(id)?.snapshot, scheduler)
    stableInstanceSignals.set(id, signal)
    return signal
  }

  const rebuildSnapshot = (): void => {
    snapshot.set({
      activeInstanceId: readActiveInstanceId(),
      instances: Array.from(instances.values(), (entry) => entry.snapshot),
      version: ++version
    })
  }

  const publishDispatchesInInvocationOrder = (): void => {
    const dispatches = dispatchesInCompletionOrder.splice(0).sort((left, right) => {
      return left.sequence - right.sequence
    })
    if (dispatches.length > 0 && dispatchListeners.size > 0) {
      notifyDispatch(
        dispatchListeners,
        dispatches.map(({ event }) => event)
      )
    }
  }

  return {
    getSnapshot: snapshot.get,
    subscribe: snapshot.subscribe,
    getActiveInstanceId: activeInstance.get,
    subscribeActiveInstance: activeInstance.subscribe,
    getInstanceDescriptors: descriptors.get,
    subscribeInstanceDescriptors: descriptors.subscribe,
    getInstance: (id) => instances.get(id)?.snapshot,
    subscribeInstance: (id, listener) => instanceSignal(id).subscribe(listener),
    subscribeDispatch(listener) {
      dispatchListeners.add(listener)
      return () => dispatchListeners.delete(listener)
    },
    publishRecordedUpdate(entry, dispatch) {
      entry.commitRevision()
      rebuildSnapshot()
      instanceSignal(entry.id).set(entry.snapshot)
      if (dispatch) {
        dispatchesInCompletionOrder.push(dispatch)
        scheduler.schedule(publishDispatchesInInvocationOrder)
      }
    },
    publishNow({ instanceId, descriptorsChanged = false, activeInstanceChanged = false } = {}) {
      scheduler.batch(() => {
        if (descriptorsChanged) {
          descriptors.set(Array.from(instances.values(), ({ id, label }) => ({ id, label })))
        }
        if (activeInstanceChanged) activeInstance.set(readActiveInstanceId())
        rebuildSnapshot()
        if (instanceId !== undefined) {
          instanceSignal(instanceId).set(instances.get(instanceId)?.snapshot)
        }
      })
    },
    beginBatch() {
      scheduler.begin()
      return scheduler.end
    },
    deferToMicrotask: scheduler.deferToMicrotask
  }
}
