import { describe, expect, it } from "vitest";
import { apply, check, createState, activeTab, type State, type Action } from "../lib/retrace/engine";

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
});
