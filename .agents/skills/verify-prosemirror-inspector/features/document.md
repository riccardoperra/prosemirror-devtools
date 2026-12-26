# Document, selection and schema

Inspect the structure of the edited list and follow its caret into the schema constraints. Adjust the pane width and compare the desktop and phone layouts.

## Sub-features

- `node-picker` highlights text in the editor and follows it through Structure, JSON and DOM.
- `document-boxes` selects a list node.
- `cursor-schema` checks the resolved selection against the schema.
- `island-layout` resizes the panes and checks dark and narrow layouts.

## How to get to it (user POV)

Choose Pick a node in the editor and point at Alpha. Escape cancels the picker. Picking the text opens Document, where Structure, JSON and DOM show the same node.

On a fresh page, choose Focus editor and press Enter. Open Document in Inspector sections. State opens the nested boxes. Selection is in Document views. Show schema at cursor opens the constraints for that position.

## Driving it with Playwright

Preconditions:

- Doctor passes with the instrumented list at caret 8.

- **Pick.** Run `pnpm verify:inspector document`. Hover over Alpha and check the text 3–8 overlay. Cancel, then pick the same text and switch to Structure, JSON and DOM. The DOM highlights Alpha at 3–8. The dispatch count stays zero.
- **Split.** In the second browser context, Enter creates two list items and puts the caret at 12.
- **Resize and select.** Press ArrowRight on the Document width separator. It moves from 360 to 384 pixels. Choose bullet_list and check its pressed state.
- **Resolve.** Choose Selection. The range is empty at 12–12. Choose Show schema at cursor. The position is 12 and the document is valid.
- **Change appearance.** Return to State and choose Cycle color theme. The panel becomes dark. At 390 pixels the islands stack and the separator disappears.
- **Proof.** Inspect the picking, rendered-dom, resized, document, selection, schema, dark and narrow captures from that run.

## Gotchas

- The editor starts with its caret at the end of Alpha. Moving it before pressing Enter changes the expected position.
- Breakpoints use the width of the mounted panel. An embedded panel may stack on a wide screen.
