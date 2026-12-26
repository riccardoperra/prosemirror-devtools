---
'prosemirror-inspector': minor
---

Use CodeUI surfaces and controls in the live inspector and offline recording viewer. Resize the list and details panes by dragging or using the keyboard. Compare dispatch costs side by side in Performance. Narrow panels stack automatically, and touch controls adapt to the device.

On wide panels, sections, views and editor tools share one row. Timeline shows the dispatch count. The editor selector keeps the active editor selected when the panel opens or another editor with the same name connects.

Panel controls now respond inside iframes and popups. Finishing the same transaction measurement twice reports an error without releasing another dispatch’s pending notifications.

Reconfiguring diagnostic retention now applies the same limits as initial setup. A zero event limit retains only the latest event and counts earlier events as discarded.
