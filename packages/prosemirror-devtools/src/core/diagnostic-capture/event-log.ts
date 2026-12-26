import type { DevtoolsDiagnosticEvent, DiagnosticEventSource } from '../diagnostics'
import { eventMetadata } from './metadata'

export type DiagnosticDispatch = DevtoolsDiagnosticEvent['dispatches'][number]

export class DiagnosticEventLog {
  readonly #running: DevtoolsDiagnosticEvent[] = []
  #retained: DevtoolsDiagnosticEvent[] = []
  #nextId = 0
  #discarded = 0

  get retained(): readonly DevtoolsDiagnosticEvent[] {
    return this.#retained
  }

  retention(): { observed: number; discarded: number; firstRetainedId: number | null } {
    return {
      observed: this.#nextId,
      discarded: this.#discarded,
      firstRetainedId: this.#retained[0]?.id ?? null
    }
  }

  begin(source: DiagnosticEventSource, args: readonly unknown[]): DevtoolsDiagnosticEvent {
    const event: DevtoolsDiagnosticEvent = {
      ...source,
      id: ++this.#nextId,
      parentId: this.#running.at(-1)?.id ?? null,
      timestamp: Date.now(),
      duration: 0,
      handled: null,
      error: null,
      metadata: eventMetadata(args),
      dispatches: []
    }
    this.#running.push(event)
    return event
  }

  settle(event: DevtoolsDiagnosticEvent): void {
    const index = this.#running.lastIndexOf(event)
    if (index >= 0) this.#running.splice(index, 1)
  }

  retain(event: DevtoolsDiagnosticEvent, budget: number): void {
    const completed = [...this.#retained, event].sort((a, b) => a.id - b.id)
    this.#discarded += Math.max(0, completed.length - budget)
    this.#retained = completed.slice(-budget)
  }

  attachDispatch(dispatch: DiagnosticDispatch, budget: number): void {
    for (const event of this.#running) {
      event.dispatches = [...event.dispatches, dispatch].slice(-budget)
    }
  }

  trim(budget: number): void {
    this.#discarded += Math.max(0, this.#retained.length - budget)
    this.#retained = this.#retained.slice(-budget)
  }

  clear(): void {
    this.#discarded += this.#retained.length
    this.#retained = []
  }

  dispose(): void {
    this.#retained = []
    this.#running.length = 0
  }
}
