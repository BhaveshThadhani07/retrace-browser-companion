import { describe, expect, it } from "vitest";
import { isLiveTabsRequest, isLiveTabsResponse } from "@/lib/retrace/live-tabs";

describe("live tab bridge messages", () => {
  it("accepts well-formed dashboard requests and tab responses", () => {
    expect(isLiveTabsRequest({
      source: "retrace-dashboard",
      type: "retrace:live-tabs:request",
      requestId: "request-1",
    })).toBe(true);
    expect(isLiveTabsResponse({
      source: "retrace-extension",
      type: "retrace:live-tabs:response",
      requestId: "request-1",
      tabs: [{ id: 1, title: "Docs", url: "https://example.com", active: true, pinned: false }],
      activities: [{ id: 1, at: 100, action: { type: "visit" }, ok: true, summary: "Visited https://example.com/" }],
    })).toBe(true);
  });

  it("rejects malformed or incomplete tab responses", () => {
    expect(isLiveTabsResponse({
      source: "retrace-extension",
      type: "retrace:live-tabs:response",
      requestId: "request-1",
      tabs: [{ id: "1", title: "Docs", url: "https://example.com", active: true, pinned: false }],
      activities: [],
    })).toBe(false);
    expect(isLiveTabsResponse({
      source: "retrace-extension",
      type: "retrace:live-tabs:response",
      requestId: "request-1",
      tabs: [],
      activities: [{ id: 1, at: "100", action: { type: "visit" }, ok: true, summary: "Visited page" }],
    })).toBe(false);
  });
});
