import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Download,
  Upload,
  Save,
  CheckCircle2,
  XCircle,
  Globe,
  Pin,
  Trash2,
  History,
} from "lucide-react";
import { Logo } from "@/components/retrace/Logo";
import { HistoryTree } from "@/components/retrace/Tree";
import {
  activeTab,
  canBack,
  canForward,
  check,
  NEW_TAB,
  tabTitle,
  type State,
  type Tab,
} from "@/lib/retrace/engine";
import {
  collectBrowserHistoryPages,
  filterAndSortBrowserHistoryPages,
  type BrowserHistoryFilter,
  type BrowserHistorySort,
} from "@/lib/retrace/browser-history";
import {
  browserReplayStateAt,
  findBrowserReplayCursor,
  updateBrowserReplayTimeline,
  type BrowserReplayTimeline as BrowserReplayData,
} from "@/lib/retrace/browser-timeline";
import {
  isLiveTabsResponse,
  LIVE_TABS_ORIGIN,
  LIVE_TABS_REQUEST_SOURCE,
  LIVE_TABS_REQUEST_TYPE,
  type BrowserActivity,
  type LiveBrowserHistoryItem,
  type BrowserTimelineResponse,
  type LiveBrowserTab,
} from "@/lib/retrace/live-tabs";
import { download, isSession, useRetrace } from "@/lib/retrace/store";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Dashboard — Retrace" },
      {
        name: "description",
        content: "Explore your tabs, history tree, action log and consistency checks.",
      },
      { property: "og:title", content: "Dashboard — Retrace" },
      {
        property: "og:description",
        content: "Explore your tabs, history tree, action log and consistency checks.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

type DisplayLogEntry = {
  key: string;
  at: number;
  source: "Browser" | "Session";
  actionType: string;
  ok: boolean;
  summary: string;
};

const HISTORY_FILTERS: { value: BrowserHistoryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "today", label: "Today" },
  { value: "pinned", label: "Pinned" },
  { value: "branches", label: "Branches" },
  { value: "closed", label: "Closed" },
];

const CHECK_LABELS: Record<string, string> = {
  tabs: "Tabs open",
  active: "Active tab",
  index: "Index valid",
  entries: "URLs valid",
  chain: "History path",
  unique: "Unique IDs",
  nav: "Navigation",
};

function historyPageLabel(url: string) {
  if (url === NEW_TAB) return "New tab";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "") + (parsed.pathname === "/" ? "" : parsed.pathname);
  } catch {
    return url;
  }
}

function relativeVisitTime(at: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60_000));
  if (minutes < 1) return "Visited just now";
  if (minutes < 60) return `Visited ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Visited ${hours} hr ago`;
  return `Visited ${new Date(at).toLocaleDateString()}`;
}

function Dashboard() {
  const r = useRetrace();
  const { state, session, travel } = r;
  const tab = activeTab(state);
  const checks = useMemo(() => check(state), [state]);
  const allOk = checks.every((c) => c.ok);
  const [playing, setPlaying] = useState(false);
  const [replaySource, setReplaySource] = useState<"Browser" | "Session">("Browser");
  const [browserCursor, setBrowserCursor] = useState(-1);
  const [historyFilter, setHistoryFilter] = useState<BrowserHistoryFilter>("all");
  const [historySort, setHistorySort] = useState<BrowserHistorySort>("recent");
  const [liveTabs, setLiveTabs] = useState<LiveBrowserTab[]>([]);
  const [browserHistory, setBrowserHistory] = useState<LiveBrowserHistoryItem[]>([]);
  const [browserActivity, setBrowserActivity] = useState<BrowserActivity[]>([]);
  const [browserReplay, setBrowserReplay] = useState<BrowserReplayData | null>(null);
  const [liveTabsStatus, setLiveTabsStatus] = useState("Connecting to the Retrace extension…");
  const fileRef = useRef<HTMLInputElement>(null);
  const previousBrowserStepCount = useRef(0);
  const browserReplayRef = useRef<BrowserReplayData | null>(null);

  useEffect(() => {
    let requestSequence = 0;
    let pendingRequest: string | null = null;
    let timeout: number | undefined;

    const onMessage = (event: MessageEvent<unknown>) => {
      if (
        event.source !== window ||
        event.origin !== LIVE_TABS_ORIGIN ||
        !isLiveTabsResponse(event.data)
      )
        return;
      if (event.data.requestId !== pendingRequest) return;

      if (timeout !== undefined) window.clearTimeout(timeout);
      pendingRequest = null;
      if ("error" in event.data) {
        setLiveTabs([]);
        if (event.data.error.startsWith("Recording is disabled.")) {
          browserReplayRef.current = null;
          previousBrowserStepCount.current = 0;
          setBrowserHistory([]);
          setBrowserActivity([]);
          setBrowserReplay(null);
          setBrowserCursor(-1);
          setLiveTabsStatus(
            "Extension connected, but recording is off. Open Retrace’s Chrome side panel and select Enable local recording.",
          );
        } else {
          setLiveTabsStatus(`Extension connection failed: ${event.data.error}`);
        }
      } else {
        const existing = browserReplayRef.current;
        const responseTimeline = event.data.timeline;
        const sourceTimeline: BrowserTimelineResponse | null = responseTimeline.baseState
          ? responseTimeline
          : existing?.baseToken === responseTimeline.baseToken &&
              responseTimeline.baseId >= existing.baseId
            ? responseTimeline
            : null;
        if (!sourceTimeline) {
          setLiveTabsStatus(
            "The extension sent an incomplete browser timeline. Reload the extension and refresh this page.",
          );
          return;
        }
        const responseActivities = event.data.activities;
        setLiveTabs(event.data.tabs);
        setBrowserHistory(event.data.history);
        setBrowserActivity((current) => {
          const incoming = responseActivities;
          const sameWindow =
            current.length === incoming.length &&
            current[0]?.id === incoming[0]?.id &&
            current[current.length - 1]?.id === incoming[incoming.length - 1]?.id;
          return sameWindow ? current : incoming;
        });
        const replay = updateBrowserReplayTimeline(
          browserReplayRef.current,
          sourceTimeline,
          responseActivities,
        );
        browserReplayRef.current = replay;
        setBrowserReplay(replay);
        setLiveTabsStatus("Connected to Chrome");
      }
    };

    const requestTabs = () => {
      if (pendingRequest) return;
      const requestId = `${Date.now()}-${++requestSequence}`;
      pendingRequest = requestId;
      window.postMessage(
        {
          source: LIVE_TABS_REQUEST_SOURCE,
          type: LIVE_TABS_REQUEST_TYPE,
          requestId,
          timelineBaseId: browserReplayRef.current?.baseId,
          timelineBaseToken: browserReplayRef.current?.baseToken,
        },
        LIVE_TABS_ORIGIN,
      );
      timeout = window.setTimeout(() => {
        if (pendingRequest !== requestId) return;
        pendingRequest = null;
        setLiveTabs([]);
        setLiveTabsStatus("Extension not detected. Reload it in Chrome and refresh this page.");
      }, 1500);
    };

    window.addEventListener("message", onMessage);
    requestTabs();
    const interval = window.setInterval(requestTabs, 3000);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearInterval(interval);
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, []);

  const actionLog = useMemo(() => {
    const entries: DisplayLogEntry[] = [
      ...session.log.map((entry) => ({
        key: `session-${entry.i}`,
        at: entry.at,
        source: "Session" as const,
        actionType: entry.action.type,
        ok: entry.ok,
        summary: entry.summary,
      })),
      ...browserActivity.map((entry) => ({
        key: `browser-${entry.id}`,
        at: entry.at,
        source: "Browser" as const,
        actionType: entry.action.type,
        ok: entry.ok,
        summary: entry.summary,
      })),
    ];
    return entries.sort((a, b) => a.at - b.at);
  }, [browserActivity, session.log]);

  const browserState = useMemo(
    () =>
      browserReplay && browserCursor >= 0
        ? browserReplayStateAt(browserReplay, browserCursor)
        : undefined,
    [browserCursor, browserReplay],
  );
  const browserStep = browserCursor > 0 ? browserReplay?.activities[browserCursor - 1] : undefined;
  const replayLimit =
    replaySource === "Browser" ? (browserReplay?.length ?? 0) - 1 : session.timeline.length - 1;
  const replayCursor = replaySource === "Browser" ? Math.max(0, browserCursor) : session.cursor;
  const browserHistoryPages = useMemo(
    () =>
      browserState
        ? filterAndSortBrowserHistoryPages(
            collectBrowserHistoryPages(browserState, browserHistory),
            historyFilter,
            historySort,
          )
        : [],
    [browserHistory, browserState, historyFilter, historySort],
  );

  useEffect(() => {
    const last = (browserReplay?.length ?? 0) - 1;
    if (last < 0) return;
    const previousLast = previousBrowserStepCount.current - 1;
    setBrowserCursor((cursor) => {
      if (cursor < 0 || (cursor === previousLast && !playing)) return last;
      return Math.min(cursor, last);
    });
    previousBrowserStepCount.current = browserReplay?.length ?? 0;
  }, [browserReplay?.baseId, browserReplay?.baseToken, browserReplay?.length, playing]);

  useEffect(() => {
    if (!playing) return;
    if (replayCursor >= replayLimit) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => {
      if (replaySource === "Browser") setBrowserCursor(replayCursor + 1);
      else travel(replayCursor + 1);
    }, 700);
    return () => clearTimeout(id);
  }, [playing, replayCursor, replayLimit, replaySource, travel]);

  const importFile = async (f: File) => {
    try {
      const d = JSON.parse(await f.text());
      const s = d.session ?? d;
      if (!isSession(s)) throw new Error();
      r.load(s);
    } catch {
      alert("That file is not a Retrace session.");
    }
  };

  const seekBrowserNode = (tabId: string, nodeId: string) => {
    if (browserReplay) {
      setPlaying(false);
      setReplaySource("Browser");
      setBrowserCursor(findBrowserReplayCursor(browserReplay, tabId, nodeId));
    }
  };

  const renderBrowserTabTree = (treeState: State, browserTab: Tab, closed = false) => (
    <details
      key={`${closed ? "closed" : "open"}-${browserTab.id}`}
      open={!closed && browserTab.id === treeState.activeTabId}
      className="rounded-lg border border-panel-foreground/10 px-3 py-2"
    >
      <summary className="cursor-pointer text-sm">
        {tabTitle(treeState, browserTab)}
        <span className="ml-2 text-[11px] opacity-50">
          {closed ? "Closed" : browserTab.id === treeState.activeTabId ? "Active" : "Open"}
        </span>
      </summary>
      <div className="mt-2">
        <HistoryTree
          state={treeState}
          tab={browserTab}
          onNodeSelect={(nodeId) => seekBrowserNode(browserTab.id, nodeId)}
        />
      </div>
    </details>
  );

  const btn =
    "inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-chip px-3 py-2 text-[13px] font-medium disabled:opacity-30";

  return (
    <div className="min-h-screen bg-panel text-panel-foreground lg:flex">
      {/* Sidebar */}
      <aside className="flex flex-col border-b border-panel-foreground/10 p-4 lg:h-screen lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div>
          <Link to="/">
            <Logo />
          </Link>
        </div>
        <p className="mt-5 text-[12px] font-medium uppercase tracking-wider opacity-50">
          Live browser tabs · {liveTabs.length}
        </p>
        <p aria-live="polite" className="mt-1 text-[11px] opacity-50">
          {liveTabsStatus}
        </p>
        <ul className="mt-2 min-h-64 max-h-[55vh] space-y-1 overflow-y-auto">
          {liveTabs.map((browserTab) => (
            <li
              key={browserTab.id}
              className={`rounded-[10px] px-3 py-2 text-sm ${browserTab.active ? "bg-tile" : ""}`}
            >
              <div className="flex items-center gap-2">
                <Globe
                  className={`size-3.5 shrink-0 ${browserTab.active ? "text-brand" : "opacity-50"}`}
                />
                <span className="min-w-0 flex-1 truncate" title={browserTab.title}>
                  {browserTab.title}
                </span>
                {browserTab.active && <span className="text-[10px] text-brand">Active</span>}
              </div>
              <p className="truncate pl-[22px] text-[11px] opacity-50" title={browserTab.url}>
                {browserTab.url}
              </p>
            </li>
          ))}
          {!liveTabs.length && liveTabsStatus === "Connected to Chrome" && (
            <li className="px-3 py-2 text-xs opacity-50">No open tabs found.</li>
          )}
        </ul>

        <div className="mt-5 lg:mt-auto">
          <p className="text-[12px] font-medium uppercase tracking-wider opacity-50">Sessions</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              className={btn}
              onClick={() => {
                const n = prompt("Name this session", `Session ${r.saved.length + 1}`);
                if (n) r.save(n);
              }}
            >
              <Save className="size-3.5" /> Save
            </button>
            <button className={btn} onClick={() => download("retrace-session.json", session)}>
              <Download className="size-3.5" /> Export
            </button>
            <button className={btn} onClick={() => fileRef.current?.click()}>
              <Upload className="size-3.5" /> Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {r.saved.map((s) => (
              <li
                key={s.name}
                className="flex items-center gap-2 rounded-[10px] bg-tile px-3 py-1.5"
              >
                <button
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => r.load(s.session)}
                >
                  {s.name}
                </button>
                <button
                  aria-label={`Delete ${s.name}`}
                  onClick={() => r.removeSaved(s.name)}
                  className="opacity-50"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Main */}
      <main className="min-w-0 flex-1 p-4 lg:h-screen lg:overflow-y-auto lg:p-6">
        <p className="mb-3 text-xs opacity-60">
          Browse with Chrome’s address bar and tabs. Retrace follows your browser trail; replay is
          visual only.
        </p>

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="rounded-[22px] bg-tile/50 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">
                {replaySource === "Browser" ? "Browser history tree" : "Session history tree"}
              </h2>
              <span className="truncate text-xs opacity-50">
                {replaySource === "Browser"
                  ? (browserStep?.summary ??
                    (browserState ? "Current browser state" : liveTabsStatus))
                  : tab
                    ? `${tabTitle(state, tab)} · step ${tab.index + 1} of ${tab.stack.length}`
                    : ""}
              </span>
            </div>
            <div className="mt-4">
              {replaySource === "Browser" ? (
                browserState ? (
                  <div className="max-h-[60vh] space-y-3 overflow-y-auto">
                    <p className="text-xs opacity-50">
                      Select a page to jump to that point in the recorded timeline.
                    </p>
                    {browserState.tabs.map((browserTab) =>
                      renderBrowserTabTree(browserState, browserTab),
                    )}
                    {browserState.closed.length > 0 && (
                      <details className="rounded-lg border border-panel-foreground/10 px-3 py-2">
                        <summary className="cursor-pointer text-sm">
                          Closed tabs · {browserState.closed.length}
                        </summary>
                        <div className="mt-2 space-y-2">
                          {browserState.closed.map((browserTab) =>
                            renderBrowserTabTree(browserState, browserTab, true),
                          )}
                        </div>
                      </details>
                    )}
                    {!browserState.tabs.length && !browserState.closed.length && (
                      <p className="text-sm opacity-50">No tabs were open at this point.</p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm opacity-60">
                    Connect the Retrace extension to see and replay your actual browser history
                    tree.
                  </p>
                )
              ) : (
                tab && <HistoryTree state={state} tab={tab} />
              )}
            </div>
          </section>

          <section className="rounded-[22px] bg-tile/50 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Consistency</h2>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-medium ${allOk ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive"}`}
              >
                {allOk ? "All good" : "Problem found"}
              </span>
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {checks.map((c) => (
                <li
                  key={c.id}
                  aria-label={`${c.label}${c.detail ? `: ${c.detail}` : ""}`}
                  className="flex min-h-9 items-center gap-2 rounded-lg bg-chip/50 px-2 py-1.5"
                >
                  {c.ok ? (
                    <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                  ) : (
                    <XCircle className="size-3.5 shrink-0 text-destructive" />
                  )}
                  <span className="min-w-0 text-xs leading-tight" title={c.label}>
                    {CHECK_LABELS[c.id] ?? c.label}
                    {c.detail ? (
                      <span className="block text-[10px] opacity-60">{c.detail}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] opacity-50">
              Back {canBack(tab) ? "available" : "unavailable"} · Forward{" "}
              {canForward(tab) ? "available" : "unavailable"}
            </p>
          </section>
        </div>

        {replaySource === "Browser" && browserState && (
          <section className="mt-4 rounded-[22px] bg-tile/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">Open tabs</h2>
              <span className="rounded-full bg-chip px-3 py-1 text-xs opacity-70">
                {liveTabs.length}
              </span>
            </div>

            {liveTabs.length ? (
              <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
                {liveTabs.map((browserTab) => (
                  <article
                    key={browserTab.id}
                    className="min-w-0 rounded-[14px] border border-panel-foreground/10 bg-tile px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Globe className="size-4 shrink-0 text-brand" />
                      <p
                        className="min-w-0 flex-1 truncate text-sm font-semibold"
                        title={browserTab.title}
                      >
                        {browserTab.title}
                      </p>
                      {browserTab.pinned && (
                        <Pin className="size-4 shrink-0 rotate-45 fill-brand text-brand" />
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 pl-7">
                      <p className="min-w-0 truncate text-xs opacity-55" title={browserTab.url}>
                        {browserTab.url || "New tab"}
                      </p>
                      {browserTab.active && (
                        <span className="shrink-0 text-[10px] text-brand">Active</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm opacity-50">
                {liveTabsStatus === "Connected to Chrome" ? "No open tabs found." : liveTabsStatus}
              </p>
            )}

            <details className="mt-4 rounded-[14px] border border-panel-foreground/10 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">
                Recent browser history and filters
                <span className="ml-2 text-xs opacity-50">{browserHistory.length}</span>
              </summary>
              <div className="mt-3 border-t border-panel-foreground/10 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    {HISTORY_FILTERS.map((filter) => (
                      <button
                        key={filter.value}
                        type="button"
                        aria-pressed={historyFilter === filter.value}
                        className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                          historyFilter === filter.value
                            ? "bg-panel-foreground text-panel"
                            : "bg-chip hover:bg-panel-foreground/10"
                        }`}
                        onClick={() => setHistoryFilter(filter.value)}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs opacity-70">
                    Sort
                    <select
                      aria-label="Sort browser history"
                      className="rounded-[10px] bg-chip px-3 py-1.5 text-sm text-panel-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                      value={historySort}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (value === "recent" || value === "oldest" || value === "alphabetical")
                          setHistorySort(value);
                      }}
                    >
                      <option value="recent">Most recent</option>
                      <option value="oldest">Oldest first</option>
                      <option value="alphabetical">A to Z</option>
                    </select>
                  </label>
                </div>

                {browserHistoryPages.length ? (
                  <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
                    {browserHistoryPages.slice(0, 60).map((page) => {
                      const label = historyPageLabel(page.url);
                      const status = page.closed
                        ? "Closed tab"
                        : page.activeTab
                          ? "Active tab"
                          : page.current
                            ? "Current page in this tab"
                            : page.preservedBranch
                              ? `Preserved branch · ${relativeVisitTime(page.at)}`
                              : page.branch
                                ? `Branch point · ${relativeVisitTime(page.at)}`
                                : relativeVisitTime(page.at);
                      const description =
                        page.title && page.title !== label ? `${page.title} · ${status}` : status;
                      const cardContent = (
                        <>
                          <span className="flex min-w-0 items-center gap-3">
                            <Globe className="size-4 shrink-0 text-brand" />
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                              {label}
                            </span>
                            {page.pinned && (
                              <Pin className="size-4 shrink-0 rotate-45 fill-brand text-brand" />
                            )}
                          </span>
                          <span className="mt-1 block truncate pl-7 text-xs opacity-55">
                            {description}
                          </span>
                        </>
                      );
                      const className =
                        "min-w-0 rounded-[14px] border border-panel-foreground/10 bg-tile px-3 py-3 text-left";
                      const tabId = page.tabId;
                      const nodeId = page.nodeId;

                      return tabId && nodeId ? (
                        <button
                          key={page.key}
                          type="button"
                          title={page.url}
                          aria-label={`Jump to ${label} in the history tree`}
                          className={`${className} transition-colors hover:border-brand/50 hover:bg-panel-foreground/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`}
                          onClick={() => seekBrowserNode(tabId, nodeId)}
                        >
                          {cardContent}
                        </button>
                      ) : (
                        <article key={page.key} title={page.url} className={className}>
                          {cardContent}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-3 text-sm opacity-50">
                    No pages match this filter in the current browser timeline.
                  </p>
                )}
              </div>
            </details>
          </section>
        )}

        <section className="mt-4 rounded-[22px] bg-tile/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <History className="size-4" /> Timeline & action log
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                aria-pressed={replaySource === "Browser"}
                disabled={!browserReplay?.length}
                className={`${btn} ${replaySource === "Browser" ? "bg-brand/20 text-brand" : ""}`}
                onClick={() => {
                  setPlaying(false);
                  setReplaySource("Browser");
                }}
              >
                Browser
              </button>
              <button
                type="button"
                aria-pressed={replaySource === "Session"}
                className={`${btn} ${replaySource === "Session" ? "bg-brand/20 text-brand" : ""}`}
                onClick={() => {
                  setPlaying(false);
                  setReplaySource("Session");
                }}
              >
                Session
              </button>
              <button
                className={btn}
                disabled={replayLimit <= 0}
                aria-label={`Replay ${replaySource.toLowerCase()} timeline`}
                onClick={() => {
                  if (playing) {
                    setPlaying(false);
                    return;
                  }
                  if (replayCursor >= replayLimit) {
                    if (replaySource === "Browser") setBrowserCursor(0);
                    else travel(0);
                  }
                  setPlaying(true);
                }}
              >
                {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}{" "}
                {playing ? "Pause" : "Replay"}
              </button>
              <button
                className={btn}
                onClick={() =>
                  download(
                    "retrace-log.json",
                    actionLog.map(({ key, ...entry }) => entry),
                  )
                }
              >
                <Download className="size-3.5" /> Export log
              </button>
            </div>
          </div>
          <input
            type="range"
            aria-label={`${replaySource} timeline position`}
            min={0}
            max={Math.max(replayLimit, 0)}
            value={Math.min(replayCursor, Math.max(replayLimit, 0))}
            disabled={replayLimit <= 0}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (replaySource === "Browser") setBrowserCursor(next);
              else travel(next);
            }}
            className="timeline-slider mt-4 w-full"
          />
          <p className="text-xs opacity-50">
            {replaySource === "Browser"
              ? `Browser step ${Math.max(replayCursor, 0)} of ${Math.max(replayLimit, 0)}${browserStep ? ` · ${browserStep.summary}` : " · starting state"}`
              : `Session moment ${session.cursor} of ${session.timeline.length - 1}`}
          </p>
          <ol className="mt-3 max-h-72 space-y-1 overflow-y-auto font-mono text-xs">
            {[...actionLog].reverse().map((entry, index) => (
              <li
                key={entry.key}
                className={`grid grid-cols-[2.5rem_4rem_minmax(0,1fr)] gap-2 rounded-md px-2 py-1 ${entry.ok ? "" : "bg-destructive/10 text-destructive"}`}
              >
                <span className="opacity-40">#{actionLog.length - index}</span>
                <span className="opacity-70">{entry.source}</span>
                <span className="truncate">
                  {entry.actionType} · {entry.summary}
                </span>
              </li>
            ))}
            {!actionLog.length && (
              <li className="opacity-50">
                No actions yet. Browser events appear when the extension is connected; session
                actions appear as you use the dashboard.
              </li>
            )}
          </ol>
        </section>
      </main>
    </div>
  );
}
