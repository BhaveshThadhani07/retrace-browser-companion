import {
  isLiveTabsRequest,
  isLiveTabsResult,
  LIVE_TABS_EXTENSION_MESSAGE,
  LIVE_TABS_ORIGIN,
  LIVE_TABS_RESPONSE_SOURCE,
  LIVE_TABS_RESPONSE_TYPE,
} from "../../src/lib/retrace/live-tabs";

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.source !== window || event.origin !== LIVE_TABS_ORIGIN || !isLiveTabsRequest(event.data)) return;

  const { requestId } = event.data;
  void chrome.runtime.sendMessage({
    type: LIVE_TABS_EXTENSION_MESSAGE,
    timelineBaseId: event.data.timelineBaseId,
    timelineBaseToken: event.data.timelineBaseToken,
  }).then((result: unknown) => {
    const response = isLiveTabsResult(result) ? result : { error: "The extension returned an invalid tab list." };
    window.postMessage({
      ...response,
      source: LIVE_TABS_RESPONSE_SOURCE,
      type: LIVE_TABS_RESPONSE_TYPE,
      requestId,
    }, LIVE_TABS_ORIGIN);
  }).catch((error: unknown) => {
    window.postMessage({
      source: LIVE_TABS_RESPONSE_SOURCE,
      type: LIVE_TABS_RESPONSE_TYPE,
      requestId,
      error: error instanceof Error ? error.message : String(error),
    }, LIVE_TABS_ORIGIN);
  });
});
