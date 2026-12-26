export function reportInspectorFailure(message: string, error: unknown): void {
  // oxlint-disable-next-line no-console -- The inspector isolates subscriber and restore failures from editor execution, so the console is the only place integrators can see them.
  console.error(`[prosemirror-inspector] ${message}`, error)
}
