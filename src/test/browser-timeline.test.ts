import { describe, expect, it } from "vitest";
import {
  browserReplayStateAt,
  findBrowserReplayCursor,
  updateBrowserReplayTimeline,
} from "@/lib/retrace/browser-timeline";
import { activeTab, createEmptyState, type BrowserReplayAction } from "@/lib/retrace/engine";
import type { BrowserActivity } from "@/lib/retrace/live-tabs";

const activity = (id: number, replayAction: BrowserReplayAction): BrowserActivity => ({
  id,
  at: id * 100,
  action: { type: replayAction.type },
  replayAction,
  ok: true,
  summary: replayAction.type,
});

describe("browser replay timeline", () => {
  it("reconstructs navigation branches and closed-tab states in event order", () => {
    const source = { baseId: 0, baseToken: "timeline-1", baseState: createEmptyState() };
    const replay = updateBrowserReplayTimeline(null, source, [
      activity(6, { type: "closeTab", tabId: "browser-tab" }),
      activity(3, { type: "navigate", tabId: "browser-tab", url: "https://b.example/" }),
      activity(1, { type: "openTab", id: "browser-tab" }),
      activity(5, { type: "navigate", tabId: "browser-tab", url: "https://c.example/" }),
      activity(2, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }),
      activity(4, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }),
    ]);

    expect(replay.length).toBe(7);
    const branched = browserReplayStateAt(replay, 5);
    expect(Object.values(branched.nodes).map((node) => node.url)).toContain("https://b.example/");
    expect(branched.tabs[0]?.stack.map((id) => branched.nodes[id]?.url)).toEqual([
      "https://a.example/",
      "https://c.example/",
    ]);
    const closed = browserReplayStateAt(replay, 6);
    expect(closed.tabs).toHaveLength(0);
    expect(closed.closed[0]?.id).toBe("browser-tab");
    expect(findBrowserReplayCursor(replay, "browser-tab", branched.tabs[0]!.stack[0]!)).toBe(4);
    expect(updateBrowserReplayTimeline(replay, source, replay.activities)).toBe(replay);
  });

  it("advances its baseline when old actions leave the retained window", () => {
    const source = { baseId: 0, baseToken: "timeline-1", baseState: createEmptyState() };
    const replay = updateBrowserReplayTimeline(null, source, [
      activity(1, { type: "openTab", id: "browser-tab" }),
      activity(2, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }),
    ]);
    const shifted = updateBrowserReplayTimeline(replay, { baseId: 1, baseToken: "timeline-1" }, [
      activity(2, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }),
      activity(3, { type: "navigate", tabId: "browser-tab", url: "https://b.example/" }),
    ]);

    expect(shifted.baseId).toBe(1);
    expect(shifted.length).toBe(3);
    const finalState = browserReplayStateAt(shifted, 2);
    expect(activeTab(finalState)?.stack.map((id) => finalState.nodes[id]?.url)).toEqual([
      "https://a.example/",
      "https://b.example/",
    ]);
  });
});
