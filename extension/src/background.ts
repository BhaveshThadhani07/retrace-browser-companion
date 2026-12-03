import { apply, createState, recordNavigation, type Action, type State } from "../../src/lib/retrace/engine";
import { LIVE_TABS_EXTENSION_MESSAGE, LIVE_TABS_ORIGIN, type LiveBrowserTab, type LiveTabsResult } from "../../src/lib/retrace/live-tabs";

interface Log { i: number; at: number; action: { type: string }; ok: boolean; summary: string }
let state: State | null = null;
let log: Log[] = [];
let queue = Promise.resolve();

async function load() {
  if (state) return;
  const d = await chrome.storage.local.get(["state", "log"]);
  state = (d["state"] as State) ?? null;
  log = (d["log"] as Log[]) ?? [];
  if (!state) {
    const tabs = await chrome.tabs.query({});
    state = createState();
    const first = state.tabs[0]!.id;
    for (const t of tabs) if (t.id !== undefined) state = recordNavigation(state, String(t.id), t.url || "about:newtab").state;
    if (tabs.length) state = apply(state, { type: "closeTab", tabId: first }).state;
    const act = tabs.find((t) => t.active);
    if (act?.id !== undefined) state = apply(state, { type: "switchTab", tabId: String(act.id) }).state;
    await chrome.storage.local.set({ state, log });
  }
}
function run(fn: (s: State) => { state: State; ok: boolean; summary: string }, type: string) {
  queue = queue.then(async () => {
    await load();
    const r = fn(state!);
    state = r.state;
    if (r.summary !== "Reload") log = [...log, { i: log.length + 1, at: Date.now(), action: { type }, ok: r.ok, summary: r.summary }].slice(-1000);
    await chrome.storage.local.set({ state, log });
  });
}
const act = (a: Action) => run((s) => apply(s, a), a.type);

chrome.webNavigation.onCommitted.addListener((d) => {
  if (d.frameId !== 0) return;
  run((s) => recordNavigation(s, String(d.tabId), d.url), d.transitionQualifiers.includes("forward_back") ? "back/forward" : "visit");
});
chrome.tabs.onCreated.addListener((t) => { if (t.id !== undefined) act({ type: "openTab", id: String(t.id) }); });
chrome.tabs.onActivated.addListener((i) => act({ type: "switchTab", tabId: String(i.tabId) }));
chrome.tabs.onRemoved.addListener((id) => act({ type: "closeTab", tabId: String(id) }));
chrome.action.onClicked.addListener((t) => { if (t.windowId !== undefined) void chrome.sidePanel.open({ windowId: t.windowId }); });
chrome.commands.onCommand.addListener(async (cmd) => {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (t?.id === undefined) return;
  if (cmd === "go-back") chrome.tabs.goBack(t.id).catch(() => act({ type: "back", tabId: String(t.id) }));
  if (cmd === "go-forward") chrome.tabs.goForward(t.id).catch(() => act({ type: "forward", tabId: String(t.id) }));
});
chrome.runtime.onMessage.addListener((m: { type: string }, sender, sendResponse) => {
  if (m.type === LIVE_TABS_EXTENSION_MESSAGE) {
    if (!sender.url?.startsWith(`${LIVE_TABS_ORIGIN}/`)) {
      sendResponse({ error: "Dashboard origin is not allowed." } satisfies LiveTabsResult);
      return;
    }
    void chrome.tabs.query({}).then((tabs) => {
      const liveTabs: LiveBrowserTab[] = tabs.flatMap((tab) => tab.id === undefined ? [] : [{
        id: tab.id,
        title: tab.title || tab.url || "Untitled tab",
        url: tab.url ?? "",
        active: tab.active,
        pinned: tab.pinned,
      }]);
      sendResponse({ tabs: liveTabs } satisfies LiveTabsResult);
    }).catch((error: unknown) => {
      sendResponse({ error: error instanceof Error ? error.message : String(error) } satisfies LiveTabsResult);
    });
    return true;
  }
  if (m.type === "initialize") {
    void load().then(() => sendResponse(true));
    return true;
  }
  if (m.type === "reset") { state = null; log = []; void chrome.storage.local.clear().then(load); }
});
