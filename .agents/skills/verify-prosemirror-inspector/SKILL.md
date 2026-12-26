---
name: verify-prosemirror-inspector
description: Drive the ProseMirror Inspector browser UI against the built package in the standalone editor. Use to reproduce an inspector bug, verify an interaction or layout change, and collect screenshots, accessibility snapshots, downloads and traces.
---

# Verify ProseMirror Inspector

Read the [feature map](features/README.md) and choose the journeys affected by the change. The primary surface is the standalone editor. The framework hosts, headless clients and Chrome bridge have additional suites.

## Launch

Work from the workspace root with Node 26 and pnpm 12.18.0. On a fresh checkout run these commands.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build:package
pnpm verify:inspector doctor
```

Rebuild after package edits. Each command that runs the inspector starts its own Vite process on an OS-assigned loopback port. Playwright takes the address from that process's output. No login, external service, saved profile or manual seeding is needed. The standalone app creates a list containing Alpha. Keep checks in one run so they share a server and execute serially in separate browser contexts. Avoid rebuilding the package during a run.

## Doctor

The read-only doctor runs before each journey. It verifies the seeded textbox, enabled Focus editor button, caret 8, empty undo and redo stacks, zero dispatches, light inspector and Transactions tab. The dedicated doctor also checks the active instance and disabled Undo button. Its passing test line signals readiness.

If a journey fails, inspect the saved trace before retrying. Run `pnpm verify:inspector doctor` again, then rerun the failing journey with a fresh context. If doctor fails, check the installed browser, package build and reported Vite output before driving anything else.

## Drive

Run `pnpm verify:inspector` for the whole map, or pass one or more names, as in `pnpm verify:inspector document timeline`. Names select spec files. Follow the [recipes](features/README.md). Extend the checks under `checks/` with user actions and role or label locators for any new path. Use the Inspector sections tab list for primary navigation and the named secondary list for a view.

For work beyond the standalone surface, run `pnpm verify` to build and check the package, examples and headless behavior. Then run `pnpm verify:browser` for development and production hosts, collaboration and Chrome MCP. The host suite needs ports 4174, 4180–4184, 4274 and 4280–4284 free. Leave existing servers alone.

## Evidence

Open the newest timestamped run under `artifacts/inspector/`. Read `results.json`, then open the relevant journey directory. Compare `before.png` and its ARIA snapshot with the named action results and inspect the trace with `pnpm exec playwright show-trace` followed by the path to `trace.zip`. Inspect any exported recording directly. Traces and downloads can contain document text. Use fixture data.

Prove the user action, resulting screen and side effect. For example, check the editor item count after restore and the exported file after download. Use real UI controls. An internal setter or test-only endpoint does not prove a user path. Mock only at a production boundary that isolates an external system. For dry runs, observe the actual files and network traffic. Report any unreachable path with the command and missing prerequisite.

## Cleanup

Playwright owns teardown on success and failure. It closes the browser contexts and terminates the single server it started. Interrupt a foreground run with Ctrl+C. Never kill processes by name. When a run ends, verify that its PNGs, ARIA text and traces are still present and that the server released its port. Keep the evidence directory. Every invocation gets a new directory.
