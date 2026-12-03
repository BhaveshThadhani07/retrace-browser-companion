# Retrace

**Retrace is a Chrome extension and companion dashboard for exploring browser
navigation as a branching history tree.** Browse in Chrome as usual; with
recording enabled, Retrace captures supported tab and navigation events,
visualizes the trail, and lets you replay recorded states in the dashboard.

> Retrace is an early-stage prototype. The Chrome extension currently connects
> only to `http://localhost:8080`; it is not yet configured for production or
> published in the Chrome Web Store.

## What it does

- Shows live Chrome tabs, including active and pinned tabs.
- Reads up to 100 recent Chrome history entries on request.
- Records supported navigation events, including page visits, Back/Forward,
  reloads, same-page history changes, and tab creation, activation, closure,
  and pin changes.
- Builds a per-tab navigation tree. Visiting a new page after going Back
  replaces the active Forward path while preserving the previous route as a
  branch.
- Presents an ordered activity log and a draggable timeline for inspecting and
  replaying recorded states.
- Provides a Chrome side panel with tabs, recent history, a tree, activity
  information, and browser navigation shortcuts.
- Persists dashboard session data locally and supports session save, restore,
  import, and export.

Retrace does not provide a separate search field or replace Chrome's address
bar. Replay is a visualization in Retrace; it does not navigate Chrome or
change its tabs.

## How it works

The project has two parts:

1. **Chrome extension (Manifest V3):** uses Chrome APIs to read tabs and recent
   history, capture supported browser events, and save the recorded trail in
   extension storage.
2. **Web dashboard:** connects to the extension on an allowed local origin and
   displays live tabs, the history tree, the activity log, and replay controls.

The browser-history model is implemented in the framework-free shared engine
at [`src/lib/retrace/engine.ts`](./src/lib/retrace/engine.ts). The extension
service worker is in [`extension/src/background.ts`](./extension/src/background.ts);
the side panel is in [`extension/src/sidepanel.ts`](./extension/src/sidepanel.ts).
The dashboard is implemented in [`src/routes/app.tsx`](./src/routes/app.tsx).

### Consent and privacy

- Recording is off until the user explicitly enables local recording in the
  extension side panel.
- Browser trail data is stored locally in Chrome extension storage. Dashboard
  session data is stored in browser `localStorage`.
- Retrace does not upload browsing history to a Retrace server.
- Retrace does not record page clicks, keystrokes, or form contents.
- Use **Stop recording & erase data** in the extension side panel to turn off
  recording and clear its saved trail.

The extension requests `tabs`, `history`, `webNavigation`, `storage`, and
`sidePanel` permissions. `tabGroups` and `bookmarks` are declared as optional
permissions and are not required for the current core workflow.

## Run locally

### Requirements

- Node.js and npm compatible with the project's Vite 8 toolchain.
- Google Chrome or another Chromium browser that supports Manifest V3 and the
  Chrome side panel API.

### Start the dashboard

```sh
npm install
npm run dev
```

Open `http://localhost:8080/app`. The extension bridge and packaged extension
are currently restricted to the exact origin `http://localhost:8080`.

### Load the extension

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose the repository's `extension/app`
   directory.
4. Open Retrace's side panel from the extension icon.
5. Select **Enable local recording**.
6. Open or refresh `http://localhost:8080/app` and confirm the dashboard
   connects to Chrome.

The unpacked extension files are in `extension/app`. A development ZIP is also
available at [`public/retrace-extension.zip`](./public/retrace-extension.zip).
For changes to extension source, rebuild the packaged files before reloading
the extension.

## Demo the history tree

1. Enable recording and open the dashboard.
2. In one Chrome tab, visit three different pages.
3. Go Back twice, then visit a fourth page.
4. Show that the new visit is on the active path and the abandoned Forward
   route remains visible as a branch.
5. Open, switch to, and close another tab. Inspect the activity log and replay
   the recorded timeline in the dashboard.

The dashboard is an observer and replay surface, not a simulated browser with
its own Visit, Back, or Forward controls. Browser data collected before
recording starts cannot be reconstructed as a complete per-tab trail; existing
tabs are seeded from their current URLs.

## Development

### Commands

```sh
npm run dev       # Start the local dashboard
npm run test      # Run the test suite
npm run lint      # Run ESLint
npm run build     # Build the dashboard
```

The extension build script is [`extension/build.sh`](./extension/build.sh). It
uses Bun to bundle the TypeScript sources and Nix to create
`public/retrace-extension.zip`. Run it from a Bash environment with Bun and
Nix installed:

```sh
bash extension/build.sh
```

After rebuilding, reload the unpacked extension from `chrome://extensions`.

### Tests

The latest recorded test run passed 12 tests across 5 files. Automated tests
cover the shared engine and replay logic; they are not a substitute for testing
Chrome events in a live browser.

## Current scope and known limitations

- **Consistency is not yet enforced after every recorded action.** The checker
  is displayed in the extension side panel, but the engine and background
  recorder do not run it as an invariant before persisting each action. The
  dashboard's Consistency panel currently checks the dashboard session model,
  not the replayed Chrome state.
- **Supported events only:** the activity log covers the navigation and tab
  events listed above, not every possible browser interaction.
- **History limits:** Chrome history queries return at most 100 recent entries;
  the extension keeps up to 1,000 recent browser activity events.
- **Window scope:** the history model has one active-tab identifier. A
  single-window demo is the safest choice; multiple Chrome windows are not
  modeled as independent sessions.
- **Session files:** dashboard session save/import/export applies to Retrace's
  in-app session model. It does not restore real Chrome windows or tabs.
- **Replay:** timeline replay reconstructs state in the dashboard only.
- **Time travel controls:** the dashboard has timeline scrubbing and replay;
  it does not currently expose separate Undo and Redo buttons.
- **Production release:** the dashboard has not been deployed to Vercel, the
  extension origin is localhost-only, and a public privacy policy is still
  needed before Chrome Web Store submission.

For a fuller product overview and the hackathon requirement assessment, see
[`APP_OVERVIEW.md`](./APP_OVERVIEW.md).

## Deployment

The dashboard uses Nitro. For a Vercel deployment, set `NITRO_PRESET` to
`vercel` for the relevant Vercel environments and run:

```sh
npm run build
```

Before deploying the extension with a production dashboard:

1. Set the exact production HTTPS origin in
   [`src/lib/retrace/live-tabs.ts`](./src/lib/retrace/live-tabs.ts).
2. Update `host_permissions` and content-script `matches` in
   [`extension/app/manifest.json`](./extension/app/manifest.json) to that same
   origin.
3. Rebuild and repackage the extension, then test the production dashboard
   with the rebuilt extension.
4. Prepare the privacy policy, permission justifications, listing graphics,
   and other Chrome Web Store submission materials.

Do not grant access to a broad `*.vercel.app` pattern. Configure only the exact
origin that hosts the dashboard.

## Project

Retrace was initially scaffolded with [Lovable](https://lovable.dev). The
Lovable editor project is available at
[lovable.dev/projects/afa0d8a8-674e-4720-99ab-d51d1616c7d3](https://lovable.dev/projects/afa0d8a8-674e-4720-99ab-d51d1616c7d3).
