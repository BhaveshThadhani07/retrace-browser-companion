//#region src/lib/retrace/live-tabs.ts
const LIVE_TABS_ORIGIN = "http://localhost:8080";
const LIVE_TABS_RESPONSE_SOURCE = "retrace-extension";
const LIVE_TABS_RESPONSE_TYPE = "retrace:live-tabs:response";
const LIVE_TABS_EXTENSION_MESSAGE = "dashboard:getLiveTabs";
function isRecord(value) {
	return typeof value === "object" && value !== null;
}
function isLiveBrowserTab(value) {
	if (!isRecord(value)) return false;
	return typeof value["id"] === "number" && typeof value["title"] === "string" && typeof value["url"] === "string" && typeof value["active"] === "boolean" && typeof value["pinned"] === "boolean";
}
function isLiveBrowserHistoryItem(value) {
	if (!isRecord(value)) return false;
	return typeof value["id"] === "string" && typeof value["title"] === "string" && typeof value["url"] === "string" && typeof value["lastVisitTime"] === "number" && Number.isFinite(value["lastVisitTime"]) && typeof value["visitCount"] === "number" && Number.isInteger(value["visitCount"]);
}
function isBrowserActivity(value) {
	if (!isRecord(value) || !isRecord(value["action"])) return false;
	return typeof value["id"] === "number" && Number.isInteger(value["id"]) && typeof value["at"] === "number" && Number.isFinite(value["at"]) && typeof value["action"]["type"] === "string" && (value["replayAction"] === void 0 || isBrowserReplayAction(value["replayAction"])) && typeof value["ok"] === "boolean" && typeof value["summary"] === "string";
}
function isBrowserReplayAction(value) {
	if (!isRecord(value) || typeof value["type"] !== "string") return false;
	const optionalTabId = value["tabId"] === void 0 || typeof value["tabId"] === "string";
	switch (value["type"]) {
		case "navigate": return typeof value["tabId"] === "string" && typeof value["url"] === "string";
		case "setPinned": return typeof value["tabId"] === "string" && typeof value["pinned"] === "boolean";
		case "visit": return typeof value["url"] === "string" && optionalTabId;
		case "back":
		case "forward": return optionalTabId;
		case "openTab": return (value["id"] === void 0 || typeof value["id"] === "string") && (value["url"] === void 0 || typeof value["url"] === "string");
		case "switchTab":
		case "pin":
		case "duplicate": return typeof value["tabId"] === "string";
		case "closeTab": return optionalTabId;
		case "reopenClosed": return true;
		case "rename": return typeof value["tabId"] === "string" && typeof value["title"] === "string";
		case "reorder": return typeof value["from"] === "number" && typeof value["to"] === "number";
		default: return false;
	}
}
function isState(value) {
	if (!isRecord(value) || !Array.isArray(value["tabs"]) || !Array.isArray(value["closed"]) || !isRecord(value["nodes"])) return false;
	const isTab = (tab) => isRecord(tab) && typeof tab["id"] === "string" && typeof tab["pinned"] === "boolean" && Array.isArray(tab["stack"]) && tab["stack"].every((nodeId) => typeof nodeId === "string") && typeof tab["index"] === "number" && Number.isInteger(tab["index"]) && (tab["title"] === void 0 || typeof tab["title"] === "string");
	const isNode = (node) => isRecord(node) && typeof node["id"] === "string" && typeof node["url"] === "string" && (node["parent"] === null || typeof node["parent"] === "string") && Array.isArray(node["children"]) && node["children"].every((nodeId) => typeof nodeId === "string") && typeof node["at"] === "number" && Number.isFinite(node["at"]);
	return value["tabs"].every(isTab) && value["closed"].every(isTab) && Object.values(value["nodes"]).every(isNode) && (typeof value["activeTabId"] === "string" || value["activeTabId"] === null) && typeof value["seq"] === "number" && Number.isInteger(value["seq"]);
}
function isBrowserTimeline(value) {
	return isRecord(value) && typeof value["baseId"] === "number" && Number.isInteger(value["baseId"]) && typeof value["baseToken"] === "string" && (value["baseState"] === void 0 || isState(value["baseState"]));
}
function isLiveTabsRequest(value) {
	return isRecord(value) && value["source"] === "retrace-dashboard" && value["type"] === "retrace:live-tabs:request" && typeof value["requestId"] === "string" && (value["timelineBaseId"] === void 0 || typeof value["timelineBaseId"] === "number" && Number.isInteger(value["timelineBaseId"])) && (value["timelineBaseToken"] === void 0 || typeof value["timelineBaseToken"] === "string");
}
function isLiveTabsResult(value) {
	if (!isRecord(value)) return false;
	if (typeof value["error"] === "string") return true;
	return Array.isArray(value["tabs"]) && value["tabs"].every(isLiveBrowserTab) && Array.isArray(value["history"]) && value["history"].every(isLiveBrowserHistoryItem) && Array.isArray(value["activities"]) && value["activities"].every(isBrowserActivity) && isBrowserTimeline(value["timeline"]);
}
//#endregion
//#region extension/src/content-bridge.ts
window.addEventListener("message", (event) => {
	if (event.source !== window || event.origin !== "http://localhost:8080" || !isLiveTabsRequest(event.data)) return;
	const { requestId } = event.data;
	chrome.runtime.sendMessage({
		type: LIVE_TABS_EXTENSION_MESSAGE,
		timelineBaseId: event.data.timelineBaseId,
		timelineBaseToken: event.data.timelineBaseToken
	}).then((result) => {
		const response = isLiveTabsResult(result) ? result : { error: "The extension returned an invalid tab list." };
		window.postMessage({
			...response,
			source: LIVE_TABS_RESPONSE_SOURCE,
			type: LIVE_TABS_RESPONSE_TYPE,
			requestId
		}, LIVE_TABS_ORIGIN);
	}).catch((error) => {
		window.postMessage({
			source: LIVE_TABS_RESPONSE_SOURCE,
			type: LIVE_TABS_RESPONSE_TYPE,
			requestId,
			error: error instanceof Error ? error.message : String(error)
		}, LIVE_TABS_ORIGIN);
	});
});
//#endregion
