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
function isBrowserActivity(value) {
	if (!isRecord(value) || !isRecord(value["action"])) return false;
	return typeof value["id"] === "number" && Number.isInteger(value["id"]) && typeof value["at"] === "number" && Number.isFinite(value["at"]) && typeof value["action"]["type"] === "string" && typeof value["ok"] === "boolean" && typeof value["summary"] === "string";
}
function isLiveTabsRequest(value) {
	return isRecord(value) && value["source"] === "retrace-dashboard" && value["type"] === "retrace:live-tabs:request" && typeof value["requestId"] === "string";
}
function isLiveTabsResult(value) {
	if (!isRecord(value)) return false;
	if (typeof value["error"] === "string") return true;
	return Array.isArray(value["tabs"]) && value["tabs"].every(isLiveBrowserTab) && Array.isArray(value["activities"]) && value["activities"].every(isBrowserActivity);
}
//#endregion
//#region extension/src/content-bridge.ts
window.addEventListener("message", (event) => {
	if (event.source !== window || event.origin !== "http://localhost:8080" || !isLiveTabsRequest(event.data)) return;
	const { requestId } = event.data;
	chrome.runtime.sendMessage({ type: LIVE_TABS_EXTENSION_MESSAGE }).then((result) => {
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
