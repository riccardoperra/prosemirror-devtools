# Timeline and performance

Follow a keyboard event to its recorded dispatch, compare the pinned evidence with the live editor and step through measured dispatches.

## Sub-features

- `event-link` follows a handler to the transaction it triggered.
- `pinned-context` keeps a dispatch available while the editor changes.
- `dispatch-cost` selects a measured dispatch and adjusts the comparison width.

## How to get to it (user POV)

Focus the editor and press Enter. Open Inspect dispatch #1 in Timeline, then Events. Follow the link back to Transactions. Context shows the active evidence. Performance opens the chart for the live session.

## Driving it with Playwright

Preconditions:

- Doctor passes. Capture profile is Instrument before state.

- **Follow a handler.** Run `pnpm verify:inspector timeline`. Inspect dispatch #1, open Events and follow the handleKeyDown call to dispatch #1 in standalone-list. Transactions becomes selected.
- **Undo.** Open Context and check Undo history. Choose Undo above the editor. The editor returns to one list item at caret 8 while the context still shows dispatch #1. Follow live returns to the live editor.
- **Compare.** The second journey starts fresh and types Review changes one character at a time after Enter. In Performance, the previous button moves from 15 / 15 to 14 / 15. Home on Dispatch cost width sets 280 pixels. The next button returns to 15 / 15.
- **Proof.** Compare transactions, events, pinned, live, performance and comparison captures and the two traces.

## Gotchas

- Attach only omits the handler evidence. A missing handler on that profile cannot verify the event link.
- Durations and wall-clock labels vary. Verify the selected dispatch, chart and editor state.
