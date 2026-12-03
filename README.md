# Retrace Browser Companion

This is the design guide:
UI style guide (paste into Lovable or Emergent)

Colors

Hero gradient, top to bottom: #1435BF 0%, #0E49D1 18%, #0768EA 36%, #0F85FD 56%, #56B8FF 80%, #A5DDF7 100%

Accent #0080FF

Panel #000000, card #262626, inactive chip #1C1C1C

White #FFFFFF, text on white #0B0B0B

Type (closest free matches)

Headline: Inter 700, 72px, line height 1.02, tracking -0.035em

Accent line: Instrument Serif Italic, 82px (one phrase per page)

Body: Inter 400, 18px, line height 1.5

Labels: Inter 500, 13px. Meta: 12px

Shape and spacing (estimated)

Radius: button 16px, small button 10px, card 14px, panel 22px, glass frame 28px, chips 999px

Spacing: 8, 12, 16, 24, 40, 64px

Glass: rgba(255,255,255,.22) fill, 1px rgba(255,255,255,.45) border, 16px blur

Components

Top nav: black tab hanging from the top edge, bottom corners rounded 24px, white small button

Primary button: black, white 16px 600 text, padding 18px 32px

Product panel: black, inside a glass frame; search row, filter chips (active is white), card grid

Hero: centered label, two-line headline, short paragraph, button, product panel

On phones: stack everything, headline about 40px, cards wrap

This is the app I want to build, you have to use chrome extensions api for accessing browser history, tabs, etc.

It will be a clone of https://workona.com/
I want the similar left side panel and interface like it.

But with extra features.

Product

7.1 Core engine (hackathon MVP, must be flawless)

Actions: visit, back, forward, open tab, switch tab.

Action log recording every action in order.

Consistency checker after every action (index in bounds, valid active tab, no invalid entries, correct back/forward availability).

Error handling: back at the start, forward at the end, missing tab, empty or invalid URL, closing the last tab.

7.2 Differentiators (hackathon stretch, all agreed)

History tree view with preserved branches.

Live consistency panel.

Time travel, undo and redo.

Action log with export and step-by-step replay.

Session save, restore, import and export.

The dashboard shows live browser tabs from the extension; the simulated session-tab
list and its tab-management controls are not part of the dashboard.

Chrome extension keyboard shortcuts and a mobile-friendly layout.

Persistence across refreshes.

7.3 Delivery: Chrome extension plus web dashboard

A web page cannot read real browser tabs or history, so Retrace ships as a Chrome extension (Manifest V3) with a companion web dashboard, both running on one shared engine. The extension holds the permissions and records real navigation; the dashboard is where users explore their trail. The extension asks only for the permissions it needs:

tabs: see, open, switch and close tabs.

history: read browser history in the extension side panel.

webNavigation: record every visit, back and forward in order.

storage: save sessions and settings on the device.

sidePanel: show Retrace inside the browser.

commands: keyboard shortcuts.

The extension reads the currently open tabs and the 100 most recent
browser-history entries directly from Chrome. At `http://localhost:8080`, the
dashboard can display live tab metadata, recent history cards, and the
extension's local browser activity log. The log records tab creation, closure,
activation, reloads, and top-level navigations, including back/forward and
same-page history changes.
The extension does not read tabs or history or record activity until the user
explicitly enables local recording in its side panel. Users can stop recording
and erase the locally saved trail from that panel. Browser activity is not
uploaded to Retrace servers.
The dashboard's browser tree shows open and recently closed tabs, and its
timeline can replay each recorded browser state. Replay is visual only: it does
not navigate or alter Chrome. Existing tabs begin at their current URL; the
extension cannot reconstruct per-tab history from before it started recording.
The bridge is allowlisted only for that origin and sends no browser data to a
server. It does not record page clicks, keystrokes, or form contents.
Search with the browser's own address bar; Retrace does not provide a separate
search field.

Optional later, asked only when a feature needs it: tabGroups and bookmarks.

Keep it very clear, minimal and simple to understand and use.
Also make a nice landing page.

The app name is: Retrace

This project was built with [Lovable](https://lovable.dev).

## Deploying the dashboard on Vercel

Import this repository into Vercel and set the `NITRO_PRESET` environment
variable to `vercel` for production, preview, and development builds. Use
`npm run build` as the build command; this generates Vercel's output format.

The extension bridge is currently restricted to `http://localhost:8080`. After
Vercel assigns the production URL, update `LIVE_TABS_ORIGIN` in
`src/lib/retrace/live-tabs.ts` and the extension's `host_permissions` and
content-script `matches` in `extension/app/manifest.json` to that exact HTTPS
origin. Rebuild and repackage the extension before installing or publishing it.
Do not grant access to all `*.vercel.app` sites.

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/afa0d8a8-674e-4720-99ab-d51d1616c7d3).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
