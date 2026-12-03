import { describe, expect, it } from "vitest";
import { isLiveTabsRequest, isLiveTabsResponse } from "@/lib/retrace/live-tabs";
import { createState } from "@/lib/retrace/engine";

describe("live tab bridge messages", () => {
  it("accepts well-formed dashboard requests and tab responses", () => {
    expect(
      isLiveTabsRequest({
        source: "retrace-dashboard",
        type: "retrace:live-tabs:request",
        requestId: "request-1",
      }),
    ).toBe(true);
    expect(
      isLiveTabsResponse({
        source: "retrace-extension",
        type: "retrace:live-tabs:response",
        requestId: "request-1",
        tabs: [{ id: 1, title: "Docs", url: "https://example.com", active: true, pinned: false }],
        history: [
          {
            id: "history-1",
            title: "Docs",
            url: "https://example.com",
            lastVisitTime: 100,
            visitCount: 1,
          },
        ],
        activities: [
          {
            id: 1,
            at: 100,
            action: { type: "visit" },
            replayAction: { type: "navigate", tabId: "1", url: "https://example.com/" },
            ok: true,
            summary: "Visited https://example.com/",
          },
        ],
        timeline: { baseId: 0, baseToken: "timeline-1", baseState: createState(0) },
      }),
    ).toBe(true);
    expect(
      isLiveTabsResponse({
        source: "retrace-extension",
        type: "retrace:live-tabs:response",
        requestId: "request-2",
        tabs: [],
        history: [],
        activities: [],
        timeline: { baseId: 0, baseToken: "timeline-1" },
      }),
    ).toBe(true);
  });

  it("rejects malformed or incomplete tab responses", () => {
    expect(
      isLiveTabsResponse({
        source: "retrace-extension",
        type: "retrace:live-tabs:response",
        requestId: "request-1",
        tabs: [{ id: "1", title: "Docs", url: "https://example.com", active: true, pinned: false }],
        activities: [],
        timeline: { baseId: 0, baseToken: "timeline-1", baseState: createState(0) },
      }),
    ).toBe(false);
    expect(
      isLiveTabsResponse({
        source: "retrace-extension",
        type: "retrace:live-tabs:response",
        requestId: "request-1",
        tabs: [],
        activities: [
          { id: 1, at: "100", action: { type: "visit" }, ok: true, summary: "Visited page" },
        ],
        timeline: { baseId: 0, baseToken: "timeline-1", baseState: createState(0) },
      }),
    ).toBe(false);
    expect(
      isLiveTabsResponse({
        source: "retrace-extension",
        type: "retrace:live-tabs:response",
        requestId: "request-1",
        tabs: [],
        history: [
          {
            id: "history-1",
            title: "Docs",
            url: "https://example.com",
            lastVisitTime: "100",
            visitCount: 1,
          },
        ],
        activities: [],
        timeline: { baseId: "0", baseToken: "timeline-1", baseState: createState(0) },
      }),
    ).toBe(false);
  });
});
