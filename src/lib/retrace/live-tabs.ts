import type { BrowserReplayAction, State } from "./engine";

export const LIVE_TABS_ORIGIN = "http://localhost:8080";
export const LIVE_TABS_REQUEST_SOURCE = "retrace-dashboard";
export const LIVE_TABS_RESPONSE_SOURCE = "retrace-extension";
export const LIVE_TABS_REQUEST_TYPE = "retrace:live-tabs:request";
export const LIVE_TABS_RESPONSE_TYPE = "retrace:live-tabs:response";
export const LIVE_TABS_EXTENSION_MESSAGE = "dashboard:getLiveTabs";

export interface LiveBrowserTab {
  id: number;
  title: string;
  url: string;
  active: boolean;
  pinned: boolean;
}

export interface LiveBrowserHistoryItem {
  id: string;
  title: string;
  url: string;
  lastVisitTime: number;
  visitCount: number;
}

export interface BrowserActivity {
  id: number;
  at: number;
  action: { type: string };
  replayAction?: BrowserReplayAction;
  ok: boolean;
  summary: string;
}

export interface BrowserTimeline {
  baseId: number;
  baseToken: string;
  baseState: State;
}

export interface BrowserTimelineResponse {
  baseId: number;
  baseToken: string;
  baseState?: State;
}

export type LiveTabsResult =
  | {
      tabs: LiveBrowserTab[];
      history: LiveBrowserHistoryItem[];
      activities: BrowserActivity[];
      timeline: BrowserTimelineResponse;
    }
  | { error: string };

export interface LiveTabsRequest {
  source: typeof LIVE_TABS_REQUEST_SOURCE;
  type: typeof LIVE_TABS_REQUEST_TYPE;
  requestId: string;
  timelineBaseId?: number;
  timelineBaseToken?: string;
}

export type LiveTabsResponse = LiveTabsResult & {
  source: typeof LIVE_TABS_RESPONSE_SOURCE;
  type: typeof LIVE_TABS_RESPONSE_TYPE;
  requestId: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLiveBrowserTab(value: unknown): value is LiveBrowserTab {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "number" &&
    typeof value["title"] === "string" &&
    typeof value["url"] === "string" &&
    typeof value["active"] === "boolean" &&
    typeof value["pinned"] === "boolean"
  );
}

function isLiveBrowserHistoryItem(value: unknown): value is LiveBrowserHistoryItem {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    typeof value["title"] === "string" &&
    typeof value["url"] === "string" &&
    typeof value["lastVisitTime"] === "number" &&
    Number.isFinite(value["lastVisitTime"]) &&
    typeof value["visitCount"] === "number" &&
    Number.isInteger(value["visitCount"])
  );
}

function isBrowserActivity(value: unknown): value is BrowserActivity {
  if (!isRecord(value) || !isRecord(value["action"])) return false;
  return (
    typeof value["id"] === "number" &&
    Number.isInteger(value["id"]) &&
    typeof value["at"] === "number" &&
    Number.isFinite(value["at"]) &&
    typeof value["action"]["type"] === "string" &&
    (value["replayAction"] === undefined || isBrowserReplayAction(value["replayAction"])) &&
    typeof value["ok"] === "boolean" &&
    typeof value["summary"] === "string"
  );
}

function isBrowserReplayAction(value: unknown): value is BrowserReplayAction {
  if (!isRecord(value) || typeof value["type"] !== "string") return false;
  const optionalTabId = value["tabId"] === undefined || typeof value["tabId"] === "string";
  switch (value["type"]) {
    case "navigate":
      return typeof value["tabId"] === "string" && typeof value["url"] === "string";
    case "setPinned":
      return typeof value["tabId"] === "string" && typeof value["pinned"] === "boolean";
    case "visit":
      return typeof value["url"] === "string" && optionalTabId;
    case "back":
    case "forward":
      return optionalTabId;
    case "openTab":
      return (
        (value["id"] === undefined || typeof value["id"] === "string") &&
        (value["url"] === undefined || typeof value["url"] === "string")
      );
    case "switchTab":
    case "pin":
    case "duplicate":
      return typeof value["tabId"] === "string";
    case "closeTab":
      return optionalTabId;
    case "reopenClosed":
      return true;
    case "rename":
      return typeof value["tabId"] === "string" && typeof value["title"] === "string";
    case "reorder":
      return typeof value["from"] === "number" && typeof value["to"] === "number";
    default:
      return false;
  }
}

function isState(value: unknown): value is State {
  if (
    !isRecord(value) ||
    !Array.isArray(value["tabs"]) ||
    !Array.isArray(value["closed"]) ||
    !isRecord(value["nodes"])
  )
    return false;
  const isTab = (tab: unknown) =>
    isRecord(tab) &&
    typeof tab["id"] === "string" &&
    typeof tab["pinned"] === "boolean" &&
    Array.isArray(tab["stack"]) &&
    tab["stack"].every((nodeId) => typeof nodeId === "string") &&
    typeof tab["index"] === "number" &&
    Number.isInteger(tab["index"]) &&
    (tab["title"] === undefined || typeof tab["title"] === "string");
  const isNode = (node: unknown) =>
    isRecord(node) &&
    typeof node["id"] === "string" &&
    typeof node["url"] === "string" &&
    (node["parent"] === null || typeof node["parent"] === "string") &&
    Array.isArray(node["children"]) &&
    node["children"].every((nodeId) => typeof nodeId === "string") &&
    typeof node["at"] === "number" &&
    Number.isFinite(node["at"]);
  return (
    value["tabs"].every(isTab) &&
    value["closed"].every(isTab) &&
    Object.values(value["nodes"]).every(isNode) &&
    (typeof value["activeTabId"] === "string" || value["activeTabId"] === null) &&
    typeof value["seq"] === "number" &&
    Number.isInteger(value["seq"])
  );
}

function isBrowserTimeline(value: unknown): value is BrowserTimelineResponse {
  return (
    isRecord(value) &&
    typeof value["baseId"] === "number" &&
    Number.isInteger(value["baseId"]) &&
    typeof value["baseToken"] === "string" &&
    (value["baseState"] === undefined || isState(value["baseState"]))
  );
}

export function isLiveTabsRequest(value: unknown): value is LiveTabsRequest {
  return (
    isRecord(value) &&
    value["source"] === LIVE_TABS_REQUEST_SOURCE &&
    value["type"] === LIVE_TABS_REQUEST_TYPE &&
    typeof value["requestId"] === "string" &&
    (value["timelineBaseId"] === undefined ||
      (typeof value["timelineBaseId"] === "number" && Number.isInteger(value["timelineBaseId"]))) &&
    (value["timelineBaseToken"] === undefined || typeof value["timelineBaseToken"] === "string")
  );
}

export function isLiveTabsResult(value: unknown): value is LiveTabsResult {
  if (!isRecord(value)) return false;
  if (typeof value["error"] === "string") return true;
  return (
    Array.isArray(value["tabs"]) &&
    value["tabs"].every(isLiveBrowserTab) &&
    Array.isArray(value["history"]) &&
    value["history"].every(isLiveBrowserHistoryItem) &&
    Array.isArray(value["activities"]) &&
    value["activities"].every(isBrowserActivity) &&
    isBrowserTimeline(value["timeline"])
  );
}

export function isLiveTabsResponse(value: unknown): value is LiveTabsResponse {
  return (
    isRecord(value) &&
    value["source"] === LIVE_TABS_RESPONSE_SOURCE &&
    value["type"] === LIVE_TABS_RESPONSE_TYPE &&
    typeof value["requestId"] === "string" &&
    isLiveTabsResult(value)
  );
}
