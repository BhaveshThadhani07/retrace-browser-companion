import { applyBrowserReplayAction, createEmptyState, currentUrl, type Action, type BrowserReplayAction, type State } from "../../src/lib/retrace/engine";
import { LIVE_TABS_EXTENSION_MESSAGE, LIVE_TABS_ORIGIN, type LiveBrowserHistoryItem, type LiveBrowserTab, type LiveTabsResult } from "../../src/lib/retrace/live-tabs";

interface Log {
  i: number;
  at: number;
  action: { type: string };
  replayAction?: BrowserReplayAction;
  ok: boolean;
  summary: string;
}
let state: State | null = null;
let log: Log[] = [];
let timelineBaseState: State | null = null;
let timelineBaseId = 0;
let timelineBaseToken = "";
let queue = Promise.resolve();
let recordingEnabled = false;
const consentReady = chrome.storage.local.get("recordingConsent").then((data) => {
  recordingEnabled = data["recordingConsent"] === true;
});

async function load() {
  await consentReady;
  if (!recordingEnabled) throw new Error("Enable local recording before accessing browser data.");
  if (state) return;
  const d = await chrome.storage.local.get(["state", "log", "timelineBaseState", "timelineBaseId", "timelineBaseToken"]);
  state = (d["state"] as State) ?? null;
  log = (d["log"] as Log[]) ?? [];
  const now = Date.now();
  if (!state) {
    const tabs = await chrome.tabs.query({});
    state = createEmptyState();
    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      const tabId = String(tab.id);
      state = applyBrowserReplayAction(state, { type: "openTab", id: tabId }, now).state;
      if (tab.url) state = applyBrowserReplayAction(state, { type: "navigate", tabId, url: tab.url }, now).state;
      if (tab.pinned) state = applyBrowserReplayAction(state, { type: "setPinned", tabId, pinned: true }, now).state;
    }
    const act = tabs.find((t) => t.active);
    if (act?.id !== undefined) state = applyBrowserReplayAction(state, { type: "switchTab", tabId: String(act.id) }, now).state;
  } else if (d["timelineBaseState"] === undefined) {
    const tabs = await chrome.tabs.query({});
    const liveIds = new Set(tabs.flatMap((tab) => (tab.id === undefined ? [] : [String(tab.id)])));
    for (const tab of [...state.tabs]) {
      if (!liveIds.has(tab.id)) state = applyBrowserReplayAction(state, { type: "closeTab", tabId: tab.id }, now).state;
    }
    for (const tab of tabs) {
      if (tab.id === undefined) continue;
      const tabId = String(tab.id);
      let modelTab: State["tabs"][number] | undefined = state.tabs.find((item) => item.id === tabId);
      if (!modelTab) {
        state = applyBrowserReplayAction(state, { type: "openTab", id: tabId }, now).state;
        modelTab = state.tabs.find((item) => item.id === tabId);
      }
      if (modelTab && tab.url && currentUrl(state, modelTab) !== tab.url) {
        state = applyBrowserReplayAction(state, { type: "navigate", tabId, url: tab.url }, now).state;
      }
      if (modelTab && modelTab.pinned !== tab.pinned) {
        state = applyBrowserReplayAction(state, { type: "setPinned", tabId, pinned: tab.pinned }, now).state;
      }
    }
    const act = tabs.find((tab) => tab.active);
    if (act?.id !== undefined) state = applyBrowserReplayAction(state, { type: "switchTab", tabId: String(act.id) }, now).state;
  }
  timelineBaseState = (d["timelineBaseState"] as State) ?? structuredClone(state);
  timelineBaseId = typeof d["timelineBaseId"] === "number" ? d["timelineBaseId"] : (log[log.length - 1]?.i ?? 0);
  timelineBaseToken = typeof d["timelineBaseToken"] === "string" ? d["timelineBaseToken"] : crypto.randomUUID();
  await chrome.storage.local.set({
    state,
    log,
    timelineBaseState,
    timelineBaseId,
    timelineBaseToken,
  });
}
function run(action: BrowserReplayAction, displayType: string = action.type) {
  const consentedWhenTriggered = recordingEnabled;
  queue = queue.then(async () => {
    await consentReady;
    if (!consentedWhenTriggered || !recordingEnabled) return;
    await load();
    const at = Date.now();
    const r = applyBrowserReplayAction(state!, action, at);
    state = r.state;
    const i = (log[log.length - 1]?.i ?? 0) + 1;
    const nextLog = [...log, { i, at, action: { type: displayType }, replayAction: action, ok: r.ok, summary: r.summary }];
    let baseAdvanced = false;
    if (nextLog.length > 1000) {
      const removed = nextLog[0];
      if (removed && removed.i > timelineBaseId) {
        if (removed.replayAction && timelineBaseState) {
          timelineBaseState = applyBrowserReplayAction(timelineBaseState, removed.replayAction, removed.at).state;
        }
        timelineBaseId = removed.i;
        baseAdvanced = true;
      }
    }
    log = nextLog.slice(-1000);
    await chrome.storage.local.set({ state, log });
    if (baseAdvanced) await chrome.storage.local.set({ timelineBaseState, timelineBaseId });
  });
}
const act = (action: Action) => run(action);

const recordBrowserNavigation = (d: chrome.webNavigation.WebNavigationTransitionCallbackDetails) => {
  if (!recordingEnabled || d.frameId !== 0) return;
  const displayType = d.transitionQualifiers.includes("forward_back") ? "back/forward" : d.transitionType === "reload" ? "reload" : "visit";
  run({ type: "navigate", tabId: String(d.tabId), url: d.url }, displayType);
};
chrome.webNavigation.onCommitted.addListener(recordBrowserNavigation);
chrome.webNavigation.onHistoryStateUpdated.addListener(recordBrowserNavigation);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(recordBrowserNavigation);
chrome.tabs.onCreated.addListener((t) => {
  if (recordingEnabled && t.id !== undefined) act({ type: "openTab", id: String(t.id) });
});
chrome.tabs.onActivated.addListener((i) => {
  if (recordingEnabled) act({ type: "switchTab", tabId: String(i.tabId) });
});
chrome.tabs.onRemoved.addListener((id) => {
  if (recordingEnabled) act({ type: "closeTab", tabId: String(id) });
});
chrome.tabs.onUpdated.addListener((id, changeInfo) => {
  if (recordingEnabled && typeof changeInfo.pinned === "boolean") {
    run({ type: "setPinned", tabId: String(id), pinned: changeInfo.pinned }, changeInfo.pinned ? "pin" : "unpin");
  }
});
chrome.action.onClicked.addListener((t) => {
  if (t.windowId !== undefined) void chrome.sidePanel.open({ windowId: t.windowId });
});
chrome.commands.onCommand.addListener(async (cmd) => {
  await consentReady;
  if (!recordingEnabled) return;
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (t?.id === undefined) return;
  if (cmd === "go-back") chrome.tabs.goBack(t.id).catch(() => act({ type: "back", tabId: String(t.id) }));
  if (cmd === "go-forward") chrome.tabs.goForward(t.id).catch(() => act({ type: "forward", tabId: String(t.id) }));
});
chrome.runtime.onMessage.addListener((m: { type: string; timelineBaseId?: number; timelineBaseToken?: string }, sender, sendResponse) => {
  if (m.type === LIVE_TABS_EXTENSION_MESSAGE) {
    if (!sender.url?.startsWith(`${LIVE_TABS_ORIGIN}/`)) {
      sendResponse({ error: "Dashboard origin is not allowed." } satisfies LiveTabsResult);
      return;
    }
    void (async () => {
      await consentReady;
      if (!recordingEnabled) {
        sendResponse({
          error: "Recording is disabled. Enable it in the Retrace side panel.",
        } satisfies LiveTabsResult);
        return;
      }
      await load();
      await queue;
      const [tabs, historyEntries] = await Promise.all([chrome.tabs.query({}), chrome.history.search({ text: "", maxResults: 100 })]);
      const liveTabs: LiveBrowserTab[] = tabs.flatMap((tab) =>
        tab.id === undefined
          ? []
          : [
              {
                id: tab.id,
                title: tab.title || tab.url || "Untitled tab",
                url: tab.url ?? "",
                active: tab.active,
                pinned: tab.pinned,
              },
            ],
      );
      const history: LiveBrowserHistoryItem[] = historyEntries.flatMap((item) =>
        item.url && typeof item.lastVisitTime === "number"
          ? [
              {
                id: `${item.url}:${item.lastVisitTime}`,
                title: item.title || item.url,
                url: item.url,
                lastVisitTime: item.lastVisitTime,
                visitCount: item.visitCount ?? 0,
              },
            ]
          : [],
      );
      const activities = log.map(({ i, ...entry }) => ({ id: i, ...entry }));
      const baseDelta = typeof m.timelineBaseId === "number" ? timelineBaseId - m.timelineBaseId : Number.POSITIVE_INFINITY;
      const includeBaseState = m.timelineBaseToken !== timelineBaseToken || baseDelta < 0 || baseDelta > 1;
      sendResponse({
        tabs: liveTabs,
        history,
        activities,
        timeline: {
          baseId: timelineBaseId,
          baseToken: timelineBaseToken,
          ...(includeBaseState ? { baseState: timelineBaseState ?? state! } : {}),
        },
      } satisfies LiveTabsResult);
    })().catch((error: unknown) => {
      sendResponse({
        error: error instanceof Error ? error.message : String(error),
      } satisfies LiveTabsResult);
    });
    return true;
  }
  if (m.type === "enableRecording") {
    void consentReady
      .then(async () => {
        queue = queue.then(async () => {
          state = null;
          log = [];
          timelineBaseState = null;
          timelineBaseId = 0;
          timelineBaseToken = "";
          await chrome.storage.local.remove(["state", "log", "timelineBaseState", "timelineBaseId", "timelineBaseToken"]);
          recordingEnabled = true;
          await chrome.storage.local.set({ recordingConsent: true });
          await load();
        });
        await queue;
        sendResponse({ ok: true });
      })
      .catch((error: unknown) => {
        sendResponse({ error: error instanceof Error ? error.message : String(error) });
      });
    return true;
  }
  if (m.type === "disableRecording") {
    void consentReady
      .then(async () => {
        recordingEnabled = false;
        await chrome.storage.local.set({ recordingConsent: false });
        queue = queue.then(async () => {
          state = null;
          log = [];
          timelineBaseState = null;
          timelineBaseId = 0;
          timelineBaseToken = "";
          await chrome.storage.local.remove(["state", "log", "timelineBaseState", "timelineBaseId", "timelineBaseToken"]);
        });
        await queue;
        sendResponse({ ok: true });
      })
      .catch((error: unknown) => {
        sendResponse({ error: error instanceof Error ? error.message : String(error) });
      });
    return true;
  }
  if (m.type === "initialize") {
    void consentReady
      .then(async () => {
        if (!recordingEnabled) throw new Error("Enable local recording before accessing browser data.");
        queue = queue.then(load);
        await queue;
        sendResponse(true);
      })
      .catch((error: unknown) => {
        sendResponse({ error: error instanceof Error ? error.message : String(error) });
      });
    return true;
  }
  if (m.type === "reset") {
    void consentReady
      .then(async () => {
        if (!recordingEnabled) throw new Error("Recording is disabled.");
        queue = queue.then(async () => {
          state = null;
          log = [];
          timelineBaseState = null;
          timelineBaseId = 0;
          timelineBaseToken = "";
          await chrome.storage.local.remove(["state", "log", "timelineBaseState", "timelineBaseId", "timelineBaseToken"]);
          await load();
        });
        await queue;
        sendResponse({ ok: true });
      })
      .catch((error: unknown) => {
        sendResponse({ error: error instanceof Error ? error.message : String(error) });
      });
    return true;
  }
});
