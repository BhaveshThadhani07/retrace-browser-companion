import { describe, expect, it } from "vitest";
import {
  activeTab,
  apply,
  applyBrowserReplayAction,
  check,
  createEmptyState,
  createState,
  type Action,
  type State,
} from "../lib/retrace/engine";

const run = (s: State, ...as: Action[]) => as.reduce((st, a) => apply(st, a, 1).state, s);
const ok = (s: State) => check(s).every((c) => c.ok);

describe("engine", () => {
  it("visit after back wipes forward history but keeps the branch", () => {
    let s = run(createState(0), { type: "visit", url: "a.com" }, { type: "visit", url: "b.com" }, { type: "back" });
    s = run(s, { type: "visit", url: "c.com" });
    const t = activeTab(s)!;
    expect(t.stack.map((n) => s.nodes[n]!.url)).toEqual(["about:newtab", "https://a.com/", "https://c.com/"]);
    expect(Object.values(s.nodes).some((n) => n.url === "https://b.com/")).toBe(true);
    expect(apply(s, { type: "forward" }).ok).toBe(false);
    expect(ok(s)).toBe(true);
  });
  it("rejects back at start, empty and invalid urls, closing last tab", () => {
    const s = createState(0);
    expect(apply(s, { type: "back" }).ok).toBe(false);
    expect(apply(s, { type: "visit", url: "  " }).ok).toBe(false);
    expect(apply(s, { type: "visit", url: "not a url" }).ok).toBe(false);
    expect(apply(s, { type: "closeTab" }).ok).toBe(false);
    expect(apply(s, { type: "switchTab", tabId: "nope" }).ok).toBe(false);
  });
  it("close and reopen keeps state consistent", () => {
    let s = run(createState(0), { type: "openTab", url: "x.com" }, { type: "closeTab" });
    expect(s.tabs.length).toBe(1);
    s = run(s, { type: "reopenClosed" });
    expect(s.tabs.length).toBe(2);
    expect(ok(s)).toBe(true);
  });
  it("replays browser navigation branches and closing the last real tab", () => {
    let s = applyBrowserReplayAction(createEmptyState(), { type: "openTab", id: "browser-tab" }, 1).state;
    s = applyBrowserReplayAction(s, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }, 2).state;
    s = applyBrowserReplayAction(s, { type: "navigate", tabId: "browser-tab", url: "https://b.example/" }, 3).state;
    s = applyBrowserReplayAction(s, { type: "navigate", tabId: "browser-tab", url: "https://a.example/" }, 4).state;
    s = applyBrowserReplayAction(s, { type: "navigate", tabId: "browser-tab", url: "https://c.example/" }, 5).state;

    expect(Object.values(s.nodes).map((node) => node.url)).toContain("https://b.example/");
    expect(activeTab(s)?.stack.map((id) => s.nodes[id]?.url)).toEqual([
      "https://a.example/",
      "https://c.example/",
    ]);

    const closed = applyBrowserReplayAction(s, { type: "closeTab", tabId: "browser-tab" }, 6);
    expect(closed.ok).toBe(true);
    expect(closed.state.tabs).toHaveLength(0);
    expect(closed.state.closed[0]?.id).toBe("browser-tab");
  });
});
