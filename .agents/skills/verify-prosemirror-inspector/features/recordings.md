# Offline recordings

Export a recorded editor session, open the file after resetting the editor and compare the selection before and after the recorded edit.

## Sub-features

- `recording-export` downloads a diagnostic recording.
- `offline-selection` reads a historical selection without replacing the live editor.

## How to get to it (user POV)

Focus the editor and press Enter. In Diagnostic recordings, refresh the sessions, choose the standalone list and select Export diagnostic recording. After Reset fixture, use Import diagnostic recording to open the saved file.

## Driving it with Playwright

Preconditions:

- Doctor passes and the browser can save a download in the run directory.

- **Export.** Run `pnpm verify:inspector recordings`. Inspect recording.json for the prosemirror-inspector-recording format, version 1 and dispatch 1.
- **Import.** Reset the fixture and load that file. The separate recording inspector identifies a read-only source.
- **Compare.** Choose read point 1 and the selection query. Before dispatch shows anchor 8 and After dispatch shows anchor 12. The live editor still has Alpha at caret 8 and zero dispatches.
- **Proof.** Keep the file, offline-before and offline-after captures and trace. The offline panel has no Restore action.

## Gotchas

- A snapshot and a diagnostic recording use different import controls. Use the file picker under Diagnostic recordings.
- Read point 1 belongs to the exported session. Do not select the new live session after resetting.
