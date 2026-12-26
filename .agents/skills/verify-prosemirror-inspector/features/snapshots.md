# Snapshots

Save a checkpoint, return to the editor and preview the changes before restoring it.

## Sub-features

- `save-checkpoint` keeps the original list across a page reload.
- `preview-restore` compares the edited list and the saved checkpoint.
- `confirm-restore` replaces the edited document and restores the caret.

## How to get to it (user POV)

Open Snapshots in Inspector sections. Choose Save current. Preview restore appears on the new card. The preview names the editor that will receive the restore.

## Driving it with Playwright

Preconditions:

- Doctor passes. The fresh browser context has no saved snapshots.

- **Save.** Run `pnpm verify:inspector snapshots`. Save current creates a card. Reopen the page in the same context and split the list with Enter.
- **Cancel.** Return to Snapshots and choose Preview restore. It names Standalone list fixture. Cancel restore closes the preview and leaves two list items.
- **Confirm.** Preview again and choose Restore to Standalone list fixture. One Alpha item remains. The caret returns to 8 and the dispatch count reaches 2.
- **Proof.** Check the preview and restored captures, including the editor status, and the intervening cancellation in the trace.

## Gotchas

- A new browser context discards saved checkpoints. Keep the save and restore in one journey.
- Editing after opening the preview invalidates it. Preview again before restoring.
