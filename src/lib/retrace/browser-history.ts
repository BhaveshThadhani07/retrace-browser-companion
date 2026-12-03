import type { State, Tab } from "./engine";
import type { LiveBrowserHistoryItem } from "./live-tabs";

export type BrowserHistoryFilter = "all" | "today" | "pinned" | "branches" | "closed";
export type BrowserHistorySort = "recent" | "oldest" | "alphabetical";

export interface BrowserHistoryPage {
  key: string;
  tabId?: string;
  nodeId?: string;
  url: string;
  title: string;
  at: number;
  visitCount: number;
  pinned: boolean;
  closed: boolean;
  activeTab: boolean;
  current: boolean;
  preservedBranch: boolean;
  branch: boolean;
}

function collectTabPages(state: State, tab: Tab, closed: boolean): BrowserHistoryPage[] {
  const root = tab.stack[0];
  if (!root) return [];

  const pages: BrowserHistoryPage[] = [];
  const visited = new Set<string>();
  const currentPath = new Set(tab.stack);

  const visit = (nodeId: string) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);

    const node = state.nodes[nodeId];
    if (!node) return;

    pages.push({
      key: `${tab.id}:${nodeId}`,
      tabId: tab.id,
      nodeId,
      url: node.url,
      title: "",
      at: node.at,
      visitCount: 0,
      pinned: tab.pinned,
      closed,
      activeTab: !closed && state.activeTabId === tab.id && tab.stack[tab.index] === nodeId,
      current: tab.stack[tab.index] === nodeId,
      preservedBranch: !currentPath.has(nodeId),
      branch: !currentPath.has(nodeId) || node.children.length > 1,
    });

    for (const childId of node.children) visit(childId);
  };

  visit(root);
  return pages;
}

export function collectBrowserHistoryPages(
  state: State,
  historyItems: LiveBrowserHistoryItem[] = [],
): BrowserHistoryPage[] {
  const treePages = [
    ...state.tabs.flatMap((tab) => collectTabPages(state, tab, false)),
    ...state.closed.flatMap((tab) => collectTabPages(state, tab, true)),
  ];
  const historyByUrl = new Map<string, LiveBrowserHistoryItem>();
  for (const item of historyItems) {
    const previous = historyByUrl.get(item.url);
    if (!previous || item.lastVisitTime > previous.lastVisitTime) historyByUrl.set(item.url, item);
  }
  const pages = treePages.map((page) => {
    const historyItem = historyByUrl.get(page.url);
    if (!historyItem) return page;
    return {
      ...page,
      title: historyItem.title,
      at: Math.max(page.at, historyItem.lastVisitTime),
      visitCount: historyItem.visitCount,
    };
  });
  const treeUrls = new Set(treePages.map((page) => page.url));

  for (const item of historyItems) {
    if (!item.url || treeUrls.has(item.url)) continue;
    treeUrls.add(item.url);
    pages.push({
      key: `history:${item.id}`,
      url: item.url,
      title: item.title,
      at: item.lastVisitTime,
      visitCount: item.visitCount,
      pinned: false,
      closed: false,
      activeTab: false,
      current: false,
      preservedBranch: false,
      branch: false,
    });
  }

  return pages;
}

export function filterAndSortBrowserHistoryPages(
  pages: BrowserHistoryPage[],
  filter: BrowserHistoryFilter,
  sort: BrowserHistorySort,
  now = Date.now(),
): BrowserHistoryPage[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const filtered = pages.filter((page) => {
    switch (filter) {
      case "today":
        return !page.closed && page.at >= startOfToday.getTime();
      case "pinned":
        return !page.closed && page.pinned;
      case "branches":
        return !page.closed && page.branch;
      case "closed":
        return page.closed;
      default:
        return !page.closed;
    }
  });

  return filtered.sort((a, b) => {
    if (sort === "alphabetical") return a.url.localeCompare(b.url) || b.at - a.at;
    return sort === "oldest" ? a.at - b.at : b.at - a.at;
  });
}
