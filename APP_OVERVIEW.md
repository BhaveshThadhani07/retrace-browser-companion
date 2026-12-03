# Retrace — App Overview

Retrace is a Chrome extension and companion dashboard that records browser tab
and navigation activity as a branching history tree. Users browse normally in
Chrome; the extension records the trail, and the dashboard visualizes and
replays it.

## What Retrace does

- Shows currently open Chrome tabs and recent browser history.
- Records top-level navigation, Back/Forward, reloads, same-page history
  changes, tab creation, activation, closure, and pinning.
- Displays per-tab navigation as a tree. A new visit after Back removes the old
  Forward path from the active history while preserving it as a branch.
- Provides an ordered activity log, timeline scrubbing, and visual replay.
- Stores dashboard sessions on the device and supports save, restore, import,
  and export of those session files.
- Includes a Chrome side panel with tabs, recent history, a tree, consistency
  checks, activity log, and browser Back/Forward shortcuts.

Retrace does not replace Chrome's address bar or navigation controls. Users
visit pages and change tabs in Chrome; Retrace observes and presents that
activity.

## Main parts

| Part | Responsibility |
| --- | --- |
| [`src/lib/retrace/engine.ts`](./src/lib/retrace/engine.ts) | Framework-free tab/history state model, actions, URL validation, branch behavior, and consistency checks. Shared with the extension. |
| [`extension/src/background.ts`](./extension/src/background.ts) | Reads Chrome tabs/history after consent, records browser events, serializes updates, and serves the dashboard bridge. |
| [`extension/src/sidepanel.ts`](./extension/src/sidepanel.ts) | Renders the extension side panel and handles its recording, export, reset, and navigation controls. |
| [`extension/src/content-bridge.ts`](./extension/src/content-bridge.ts) | Relays requests between the allowed dashboard origin and the extension service worker. |
| [`src/routes/app.tsx`](./src/routes/app.tsx) | Dashboard: live tabs, browser tree, history list, consistency panel, timeline, log, and session controls. |
| [`src/lib/retrace/browser-timeline.ts`](./src/lib/retrace/browser-timeline.ts) | Reconstructs browser state at a selected replay position. |
| [`src/lib/retrace/store.ts`](./src/lib/retrace/store.ts) | Local dashboard session snapshots, saved sessions, undo/redo cursor operations, import, and export. |

## User experience and features

### Landing page

The landing page introduces the product, lists its main features, and offers
the extension download and dashboard links.

### Chrome extension

- Manifest V3 extension with an action button and side panel.
- Requests `tabs`, `history`, `webNavigation`, `storage`, and `sidePanel`
  permissions; keyboard shortcuts are declared through `commands`.
- Requires the user to enable local recording in the side panel before it reads
  tabs/history or records activity. **Stop recording & erase data** disables
  recording and clears the extension's saved trail.
- Reads the 100 most recent Chrome history entries when the side panel or
  dashboard requests them. This is not a full-history import.
- Keeps up to 1,000 recent browser activity events in extension storage; older
  events are rolled into a timeline baseline. The browser model retains up to
  20 recently closed tabs.
- Does not record page clicks, keystrokes, or form contents.

### Dashboard

- Live tab list, including active and pinned status.
- Browser history tree with the current path and preserved branches; closed
  tabs are grouped separately.
- Open tabs are shown prominently. Recent history, filters, and sorting are
  behind an expandable section.
- History filters: All, Today, Pinned, Branches, and Closed. Sort order:
  Most recent, Oldest first, or A to Z.
- Browser and session timeline modes, a draggable timeline, replay/pause, and
  JSON export of the combined activity log.
- Session save, restore, import, and export. These operate on Retrace's
  dashboard session model; they do **not** close, open, or restore real Chrome
  windows/tabs.
- Dashboard session snapshots are persisted in `localStorage`; the session
  timeline retains up to 300 states.

### Replay and time travel

Replay rebuilds the selected browser/session state in the dashboard. It is
**visual only** and does not navigate Chrome or alter its tabs. The timeline
slider supports moving to a specific recorded point. The current dashboard
does not expose separate Undo and Redo buttons.

## Hackathon requirement assessment

| Requirement | Status | What the implementation currently does |
| --- | --- | --- |
| Visit pages, go Back/Forward, open tabs, and switch tabs | **Met for normal Chrome use** | Users perform these actions in Chrome. The extension observes navigation and tab events; the shared engine models the corresponding actions. |
| Visiting a new page after Back replaces Forward history | **Met** | The active tab stack is truncated at the current position. The old path remains in the tree as a preserved branch. |
| Keep an ordered action log | **Met for supported browser events, after opt-in** | The extension serializes updates and assigns increasing event IDs. It records navigation and tab events listed above, not every possible browser interaction. |
| Check history/tab consistency after every action | **Partially met; needs hardening** | A seven-item `check()` is displayed in the extension side panel and dashboard. However, the engine and background recorder do not run it as an invariant before persisting each action. Also, the dashboard's Consistency panel currently checks the dashboard session state, not the replayed Chrome state. |
| Error handling for boundaries and invalid actions | **Covered in the engine model** | The engine returns failures for invalid/empty URLs, Back/Forward at the ends, missing tabs, and closing the last simulated tab. The browser itself also constrains real navigation actions. |

### Consistency checks

The checker reports whether:

1. At least one modeled tab is open.
2. The active tab exists.
3. Each history index is in bounds.
4. History entries contain valid URLs.
5. Each tab's current stack is a valid parent/child path.
6. Tab IDs are unique.
7. Back/Forward availability matches the active tab's position.

For a strict “checks after every action” claim, the checker should be called
from the engine/recording path for every successful action, and the dashboard
should check the current browser replay state when Browser mode is selected.
Add tests for those paths before describing consistency as enforced.

## Data handling and important limits

- Capturing starts only after explicit user consent.
- Browser trail and dashboard session data are stored locally in Chrome
  extension storage and browser `localStorage`; the app does not upload browser
  history to a Retrace server.
- Chrome's recent-history API result is capped at 100 entries.
- Retrace cannot reconstruct a tab's earlier per-tab navigation path from
  before recording was enabled. Existing tabs are seeded from their current
  URLs.
- Browser activity capture covers the listed navigation/tab events. It does
  not capture arbitrary page interactions.
- The engine models one active tab ID. Multiple Chrome windows and
  background-tab activation semantics are not modeled as independent browser
  sessions; a single-window demo is the safest scope.
- The dashboard-to-extension bridge is currently allowlisted only for
  `http://localhost:8080`. The current extension ZIP is for local development,
  not a production Vercel domain or a published Chrome Web Store release.

## Run and demo locally

1. Install dependencies and start the dashboard with `npm install` and
   `npm run dev`. Use the printed dashboard URL; the current extension package
   is restricted to `http://localhost:8080`.
2. In Chrome, open `chrome://extensions`, enable Developer mode, and choose
   **Load unpacked**, selecting the `extension/app` folder.
3. Open Retrace's Chrome side panel and select **Enable local recording**.
4. Open the dashboard at `http://localhost:8080/app`. Confirm it reports
   **Connected to Chrome** and shows the live tabs.
5. In one Chrome window, visit three distinct pages in one tab. Go Back twice,
   then visit a fourth page. Show that the old Forward route remains as a
   branch while the new route is active.
6. Open another tab, switch between tabs, close one, and show the activity log,
   tree, and timeline replay. Allow a few seconds for the dashboard's polling
   bridge to refresh.

**Demo note:** the dashboard is an observer/replay surface, not a simulated
browser with its own Visit/Back/Forward buttons. Explain this to judges before
the demo.

## Tests and release status

The latest recorded project test run passed **12 tests across 5 files**.
Dashboard production builds and extension TypeScript/package checks have also
passed. These checks do not replace a full end-to-end test of every Chrome
event in a live browser.

**Showcase assessment:** Retrace is suitable to showcase as a working
hackathon prototype when the extension is loaded, consent is enabled, and the
demo uses the local allowed origin. The core branching behavior and browser
capture are demonstrable. Do not claim that every requirement is fully
enforced yet: the per-action consistency invariant and dashboard browser-state
consistency display need the hardening described above.

**Not production/Web Store ready yet:** the dashboard has not been deployed to
Vercel, the production origin is not known/configured, and the project has no
public privacy-policy page. Once Vercel assigns the exact HTTPS domain, update
the bridge and extension origin permissions, rebuild the package, and publish
a privacy policy before submitting the extension.
