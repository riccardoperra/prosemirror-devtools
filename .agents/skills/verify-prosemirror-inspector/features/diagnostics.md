# Plugins, rendering and tool discovery

Filter the plugin list, see which rendering callbacks were observed and check which tools the browser bridge offers.

## Sub-features

- `plugin-search` narrows the plugin list to history.
- `rendering-coverage` distinguishes decorations from node views.
- `tool-discovery` checks the offered tools and initial call history.

## How to get to it (user POV)

Choose Plugins in Inspector sections. Use Search plugins and the Rendering tab in Plugins views. Open WebMCP from Inspector sections and choose Available tools.

## Driving it with Playwright

Preconditions:

- Doctor passes with the standalone fixture. No external tool client has called this fresh page.

- **Filter.** Run `pnpm verify:inspector diagnostics`. After Enter, search for history. The history plugin remains selected and the unrelated plugin rows disappear.
- **Inspect coverage.** Open Rendering. Decorations has no observations. Choose Node views 0 and check the empty node view message.
- **Discover.** Open WebMCP. Call history starts empty. Available tools lists prosemirror_editors under Chrome DevTools MCP tools.
- **Proof.** Check the plugins, rendering and tools captures.

## Gotchas

- Plugins names both a section and its first view. Use the named tab lists to disambiguate them.
- This fixture has no custom node view. The host suite covers actual node views in Tiptap. Tool discovery alone does not demonstrate a tool call. Use the Chrome bridge check from the skill for that path.
