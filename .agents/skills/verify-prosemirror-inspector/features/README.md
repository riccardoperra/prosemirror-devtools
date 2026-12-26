# Inspector feature map

Run the [launch and doctor steps](../SKILL.md#launch) first. Each command below runs a complete user journey in Chromium, including the health check. Every journey starts with a fresh standalone list. Run `pnpm verify:inspector` to check the full map with one server.

| Feature                                                 | Command                             | Evidence to inspect                                                                    |
| ------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------- |
| [Document, selection and schema](document.md)           | `pnpm verify:inspector document`    | Node picker, rendered DOM, resized islands, cursor, schema, dark and narrow views      |
| [Timeline and performance](timeline.md)                 | `pnpm verify:inspector timeline`    | Pinned dispatch, Undo, live context, measured chart and comparison                     |
| [Snapshots](snapshots.md)                               | `pnpm verify:inspector snapshots`   | Persisted checkpoint, restore preview, unchanged editor on cancel and confirmed result |
| [Plugins, rendering and tool discovery](diagnostics.md) | `pnpm verify:inspector diagnostics` | Filtered list, observed coverage and available tools                                   |
| [Offline recordings](recordings.md)                     | `pnpm verify:inspector recordings`  | Downloaded JSON and both sides of the recorded selection                               |

Record the command and run directory with the result. Inspect the trace for actions, the ARIA text for state and the PNGs for visual regressions. A passing journey covers only the entry points it exercised. Preserve failed attempts. Add a linked feature file and a corresponding check for each new journey.
