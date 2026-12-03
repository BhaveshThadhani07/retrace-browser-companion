import { describe, expect, it } from "vitest";
import { apply, createState, type State } from "../lib/retrace/engine";
import {
  collectBrowserHistoryPages,
  filterAndSortBrowserHistoryPages,
} from "../lib/retrace/browser-history";

const applyAt = (state: State, action: Parameters<typeof apply>[1], at: number) =>
  apply(state, action, at).state;

describe("browser history page filters and sorting", () => {
  it("filters preserved branches, pinned tabs, and closed tabs", () => {
    const now = new Date(2026, 11, 4, 12).getTime();
    let state = createState(now - 36 * 60 * 60 * 1000, "https://start.example/");
    state = applyAt(
      state,
      { type: "visit", url: "mdn.io/history-api" },
      new Date(2026, 11, 4, 8).getTime(),
    );
    state = applyAt(
      state,
      { type: "visit", url: "github.com/retrace" },
      new Date(2026, 11, 4, 9).getTime(),
    );
    state = applyAt(state, { type: "back" }, new Date(2026, 11, 4, 10).getTime());
    state = applyAt(
      state,
      { type: "visit", url: "news.ycombinator.com" },
      new Date(2026, 11, 4, 11).getTime(),
    );
    state = applyAt(state, { type: "pin", tabId: state.tabs[0]!.id }, now);
    state = applyAt(state, { type: "openTab", url: "closed.example" }, now);
    state = applyAt(state, { type: "closeTab" }, now);

    const pages = collectBrowserHistoryPages(state);
    const branches = filterAndSortBrowserHistoryPages(pages, "branches", "recent", now);
    const pinned = filterAndSortBrowserHistoryPages(pages, "pinned", "recent", now);
    const closed = filterAndSortBrowserHistoryPages(pages, "closed", "recent", now);
    const allOpenPages = filterAndSortBrowserHistoryPages(pages, "all", "recent", now);

    const branchPoint = pages.find((page) => page.url === "https://mdn.io/history-api");
    expect(branches.map((page) => page.url)).toContain("https://mdn.io/history-api");
    expect(branches.map((page) => page.url)).toContain("https://github.com/retrace");
    expect(branchPoint?.branch).toBe(true);
    expect(branchPoint?.preservedBranch).toBe(false);
    expect(pinned.length).toBeGreaterThan(0);
    expect(pinned.every((page) => page.pinned)).toBe(true);
    expect(closed.map((page) => page.url)).toContain("https://closed.example/");
    expect(allOpenPages.every((page) => !page.closed)).toBe(true);
  });

  it("filters visits to today and orders pages by visit time or URL", () => {
    const now = new Date(2026, 11, 4, 12).getTime();
    let state = createState(now - 36 * 60 * 60 * 1000, "https://start.example/");
    state = applyAt(state, { type: "visit", url: "z.example" }, new Date(2026, 11, 4, 8).getTime());
    state = applyAt(state, { type: "visit", url: "a.example" }, new Date(2026, 11, 4, 9).getTime());

    const pages = collectBrowserHistoryPages(state);

    expect(filterAndSortBrowserHistoryPages(pages, "today", "recent", now)).toHaveLength(2);
    expect(filterAndSortBrowserHistoryPages(pages, "all", "recent", now)[0]?.url).toBe(
      "https://a.example/",
    );
    expect(filterAndSortBrowserHistoryPages(pages, "all", "alphabetical", now)[0]?.url).toBe(
      "https://a.example/",
    );
  });

  it("merges recent Chrome history details without duplicating tree pages", () => {
    const state = createState(1, "https://start.example/");
    const pages = collectBrowserHistoryPages(state, [
      {
        id: "history-start",
        title: "Start page",
        url: "https://start.example/",
        lastVisitTime: 100,
        visitCount: 3,
      },
      {
        id: "history-mdn",
        title: "MDN History API",
        url: "https://mdn.io/history-api",
        lastVisitTime: 200,
        visitCount: 1,
      },
    ]);

    expect(pages).toHaveLength(2);
    expect(pages.find((page) => page.url === "https://start.example/")).toMatchObject({
      title: "Start page",
      at: 100,
      visitCount: 3,
    });
    expect(pages.find((page) => page.url === "https://mdn.io/history-api")).toMatchObject({
      title: "MDN History API",
      branch: false,
    });
  });
});
