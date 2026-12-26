# ProseMirror Inspector design guide

The inspector uses [CodeUI’s Inkstone design system](https://ui.codeimage.dev/docs/agents). This guide records the choices specific to an inspector mounted inside someone else’s page. Start with the [import map](https://ui.codeimage.dev/llms.txt) and the component’s anatomy when adding a control.

## Rendering and isolation

Solid 1 powers the inspector and its chart adapter. The current CodeUI Solid components require Solid 2. Use the [framework-neutral helpers and CSS](https://ui.codeimage.dev/docs/installation#css-without-solid) from `@codeui/styles`. The app supplies behavior through native controls and Solid signals. The build bundles the kit. Hosts need no UI package or additional framework runtime.

The live and recording roots carry `data-prosemirror-ui` and the resolved `data-cui-theme`. TanStack supplies the theme when embedded. Keep the host document’s root and the editor outside the inspector theme.

- [styles.ts](packages/prosemirror-devtools/src/panel/styles.ts) imports the shared reset, theme and component styles. Add only the CSS entries used by the inspector.
- [The package build](packages/prosemirror-devtools/tsdown.config.ts) scopes the kit’s root selectors and namespaces its cascade layers. [host.css](packages/prosemirror-devtools/src/panel/host.css) places the reset before CodeUI and rolls back host element rules.
- Keep layout CSS unlayered and scoped. Import a feature’s module where it is used. Place shared controls and layout helpers in [ui](packages/prosemirror-devtools/src/panel/ui). Keep the public `--prosemirror-devtools-*` variables available to extensions.
- Use [usePanelDocument](packages/prosemirror-devtools/src/panel/hooks/use-panel-document.ts) for the live inspector and recording viewer. A popup or iframe needs both the stylesheet and Solid’s delegated events on its own document. Editor highlights belong to the editor’s document.
- Set font properties individually when a rule also sets numeric variants or font features. Chromium can drop a variable-based `font` shorthand when serializing such a rule for another document.

## Surfaces

| Surface       | CodeUI choice                                | Inspector use                                                            |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| Page          | `--cui-surface-panel`                        | Header, toolbar and gaps between islands                                 |
| Main island   | `islandStyleProps({ variant: 'main' })`      | A list pane, detail pane, chart or standalone workspace                  |
| Group island  | `islandStyleProps({ variant: 'default' })`   | Related facts, a checkpoint or a comparison within a main island         |
| Raised island | `variant: 'raised'`                          | Nested document nodes                                                    |
| Content       | `islandStyleProps.content({ padding: '3' })` | 12px inside the pane, once per padded area                               |
| Stack         | `stackStyleProps`                            | Headings, metadata and related actions, with gaps from the spacing scale |

Give the page a 6px inset and use 6px between ordinary islands. Let the kit set the radius and surface contrast. Keep live navigation on the page and lists inside their island. Omit extra divider lines, elevated shadows and borders between list rows. Use the kit’s own cell treatment for tables. A focus outline, selected node outline, editor highlight or chart reference line communicates state.

The offline viewer keeps its source, controls and evidence in a single scrollable island. A wrapped toolbar can otherwise occupy almost the entire height of a short host.

### Resizable panes

[ResizableSplit](packages/prosemirror-devtools/src/panel/ui/resizable-split.tsx) implements the [resizable island pattern](https://ui.codeimage.dev/docs/components/resizable#islands). Each island leaves 4px beside the same 8px handle. The resting line is transparent. CodeUI shows it on hover, pointer drag and keyboard focus.

Use native pointer focus so a first drag inside an iframe keeps the 1px drag line. Keyboard focus draws a 2px line. The inspector puts the tree on the left and uses the kit’s 12px content padding to leave room for the document tree.

The primary pane starts at 360px, ranges from 280 to 480px and leaves at least 280px for details when split. Performance starts its cost comparison at equal widths. Both layouts support pointer capture. Arrow keys move the handle by 24px in the indicated direction. Hold Shift to go to that limit, or use Home and End for the minimum and maximum. The separator reports the primary pane’s size in pixels and its controlled element.

At a panel width of 768px or less, stack the panes and remove the horizontal resize control from keyboard navigation. Restore the preferred width when space permits. Use container queries so a narrow embedded inspector behaves like a narrow standalone one.

## Controls and content

Use [controls.ts](packages/prosemirror-devtools/src/panel/ui/controls.ts) for shared actions, fields and tables and [layout.ts](packages/prosemirror-devtools/src/panel/ui/layout.ts) for headings, notes and groups. Read color, spacing, typography, radius and motion from kit tokens. Reserve measured geometry for diagrams, chart coordinates and the split’s size constraints.

- Use sentence case. Name each button, field, tab list and separator. Preserve the accessible label when a narrow layout shows only the icon.
- Let CodeUI choose touch density on coarse pointers. Keep common controls at least 28px on desktop and 40px on touch screens. Touch fields use at least 16px text.
- Reserve monospace for code, positions and measured values. Use explicit labels for capture gaps, missing instrumentation, read-only recordings and failed operations. Color supplements the label.
- Use the selected row to connect list and details. Make the action available by keyboard and touch. Keep long JSON, document paths and chart timelines inside their scroll area.

### Inspector header

The [navigation bar](packages/prosemirror-devtools/src/panel/shell/panel-navigation.tsx) starts with CodeUI Tabs. The indicator marks the active section. Show the dispatch count once, on Timeline. Keep enough space for three digits so edits leave the following tabs in place. Put the section’s views beside the tabs and the editor switcher, node picker and theme control at the far end. Embedded hosts supply their own theme.

Let the available panel width decide when to wrap. Keep a single row on wide screens. On narrower panels the editor controls move up, then tabs use icons and finally the view switch spans its own row. Keep the selected tab visible when the panel shrinks.

Tab changes and keyboard focus are immediate. A pointer press gives a small amount of feedback unless the user prefers reduced motion. CodeUI tooltips identify icons on focus or after the first hover delay. Moving to a neighboring icon skips the delay. Escape dismisses the hint.

### View switch

[ViewSwitch](packages/prosemirror-devtools/src/panel/ui/view-switch.tsx) presents mutually exclusive representations of one data set. Give the group a name, expose the active button with `aria-pressed` and use CodeUI’s segmented control parts. Use the named tab lists for navigation between panels.

## Verification

Run `pnpm verify`, then `pnpm verify:browser`. The [CodeUI checks](e2e/codeui.spec.ts) measure surfaces, touch targets, handle states and stacking. The [header checks](e2e/panel-navigation.spec.ts) cover tab positions, reachability, keyboard focus, tooltips and reduced motion. The [isolation checks](e2e/host-css-isolation.spec.ts) compare controls before and after a host injects global CSS. Use the [verification skill](.agents/skills/verify-prosemirror-inspector/SKILL.md) for before and after screenshots, ARIA snapshots and traces. Review the image with actual editor changes in both themes.

To check the header and split panes in all three browser engines, run the focused suite after the workspace build.

```sh
pnpm exec playwright install chromium firefox webkit
pnpm exec playwright test --browser=all e2e/codeui.spec.ts e2e/panel-navigation.spec.ts e2e/host-css-isolation.spec.ts
```

Test a pointer drag, an arrow key and keyboard focus separately. Firefox can keep pointer focus after an arrow key resizes the pane. Use Shift+Tab and then Tab to return to the handle and check CodeUI’s `:focus-visible` line.
