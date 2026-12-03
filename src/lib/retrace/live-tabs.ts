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

export interface BrowserActivity {
  id: number;
  at: number;
  action: { type: string };
  ok: boolean;
  summary: string;
}

export type LiveTabsResult = { tabs: LiveBrowserTab[]; activities: BrowserActivity[] } | { error: string };

export interface LiveTabsRequest {
  source: typeof LIVE_TABS_REQUEST_SOURCE;
  type: typeof LIVE_TABS_REQUEST_TYPE;
  requestId: string;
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
  return typeof value["id"] === "number"
    && typeof value["title"] === "string"
    && typeof value["url"] === "string"
    && typeof value["active"] === "boolean"
    && typeof value["pinned"] === "boolean";
}

function isBrowserActivity(value: unknown): value is BrowserActivity {
  if (!isRecord(value) || !isRecord(value["action"])) return false;
  return typeof value["id"] === "number"
    && Number.isInteger(value["id"])
    && typeof value["at"] === "number"
    && Number.isFinite(value["at"])
    && typeof value["action"]["type"] === "string"
    && typeof value["ok"] === "boolean"
    && typeof value["summary"] === "string";
}

export function isLiveTabsRequest(value: unknown): value is LiveTabsRequest {
  return isRecord(value)
    && value["source"] === LIVE_TABS_REQUEST_SOURCE
    && value["type"] === LIVE_TABS_REQUEST_TYPE
    && typeof value["requestId"] === "string";
}

export function isLiveTabsResult(value: unknown): value is LiveTabsResult {
  if (!isRecord(value)) return false;
  if (typeof value["error"] === "string") return true;
  return Array.isArray(value["tabs"])
    && value["tabs"].every(isLiveBrowserTab)
    && Array.isArray(value["activities"])
    && value["activities"].every(isBrowserActivity);
}

export function isLiveTabsResponse(value: unknown): value is LiveTabsResponse {
  return isRecord(value)
    && value["source"] === LIVE_TABS_RESPONSE_SOURCE
    && value["type"] === LIVE_TABS_RESPONSE_TYPE
    && typeof value["requestId"] === "string"
    && isLiveTabsResult(value);
}
