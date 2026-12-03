import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Plus, X, Pin, Copy, Pencil, Undo2, Redo2, Play, Pause, Download, Upload, Save,
  CheckCircle2, XCircle, RotateCcw, Globe, GraduationCap, ChevronUp, ChevronDown, Trash2, History,
} from "lucide-react";
import { Logo } from "@/components/retrace/Logo";
import { HistoryTree } from "@/components/retrace/Tree";
import { activeTab, canBack, canForward, check, tabTitle, type Action } from "@/lib/retrace/engine";
import {
  isLiveTabsResponse,
  LIVE_TABS_ORIGIN,
  LIVE_TABS_REQUEST_SOURCE,
  LIVE_TABS_REQUEST_TYPE,
  type LiveBrowserTab,
} from "@/lib/retrace/live-tabs";
import { download, isSession, useRetrace } from "@/lib/retrace/store";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Dashboard — Retrace" },
      { name: "description", content: "Explore your tabs, history tree, action log and consistency checks." },
      { property: "og:title", content: "Dashboard — Retrace" },
      { property: "og:description", content: "Explore your tabs, history tree, action log and consistency checks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

const TUTORIAL: { say: string; action: Action }[] = [
  { say: "Visit a page: wikipedia.org", action: { type: "visit", url: "wikipedia.org" } },
  { say: "Visit another: wikipedia.org/wiki/Cat", action: { type: "visit", url: "wikipedia.org/wiki/Cat" } },
  { say: "And one more: wikipedia.org/wiki/Lion", action: { type: "visit", url: "wikipedia.org/wiki/Lion" } },
  { say: "Go back twice. Cat and Lion are now 'forward'.", action: { type: "back" } },
  { say: "Back once more.", action: { type: "back" } },
  { say: "Now visit a new page. A normal browser wipes your forward history here…", action: { type: "visit", url: "wikipedia.org/wiki/Dog" } },
  { say: "…but Retrace keeps it. Cat and Lion stay in the tree as a preserved branch. Try Forward: it is correctly unavailable.", action: { type: "forward" } },
];

function Dashboard() {
  const r = useRetrace();
  const { state, session, dispatch, travel } = r;
  const tab = activeTab(state);
  const checks = useMemo(() => check(state), [state]);
  const allOk = checks.every((c) => c.ok);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tut, setTut] = useState<number | null>(null);
  const [liveTabs, setLiveTabs] = useState<LiveBrowserTab[]>([]);
  const [liveTabsStatus, setLiveTabsStatus] = useState("Connecting to the Retrace extension…");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let requestSequence = 0;
    let pendingRequest: string | null = null;
    let timeout: number | undefined;

    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== window || event.origin !== LIVE_TABS_ORIGIN || !isLiveTabsResponse(event.data)) return;
      if (event.data.requestId !== pendingRequest) return;

      if (timeout !== undefined) window.clearTimeout(timeout);
      pendingRequest = null;
      if ("error" in event.data) {
        setLiveTabs([]);
        setLiveTabsStatus(`Extension connection failed: ${event.data.error}`);
      } else {
        setLiveTabs(event.data.tabs);
        setLiveTabsStatus("Connected to Chrome");
      }
    };

    const requestTabs = () => {
      if (pendingRequest) return;
      const requestId = `${Date.now()}-${++requestSequence}`;
      pendingRequest = requestId;
      window.postMessage({
        source: LIVE_TABS_REQUEST_SOURCE,
        type: LIVE_TABS_REQUEST_TYPE,
        requestId,
      }, LIVE_TABS_ORIGIN);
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

  useEffect(() => {
    if (!playing) return;
    if (session.cursor >= session.timeline.length - 1) { setPlaying(false); return; }
    const id = setTimeout(() => travel(session.cursor + 1), 700);
    return () => clearTimeout(id);
  }, [playing, session.cursor, session.timeline.length, travel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).tagName === "INPUT";
      if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); dispatch({ type: "back" }); }
      else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); dispatch({ type: "forward" }); }
      else if (e.altKey && e.shiftKey && e.key.toLowerCase() === "t") { e.preventDefault(); dispatch({ type: "reopenClosed" }); }
      else if (e.altKey && e.key.toLowerCase() === "t") { e.preventDefault(); dispatch({ type: "openTab" }); }
      else if (e.altKey && e.key.toLowerCase() === "w") { e.preventDefault(); dispatch({ type: "closeTab" }); }
      else if (!typing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); travel(e.shiftKey ? "redo" : "undo"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch, travel]);

  const importFile = async (f: File) => {
    try { const d = JSON.parse(await f.text()); const s = d.session ?? d; if (!isSession(s)) throw new Error(); r.load(s); }
    catch { alert("That file is not a Retrace session."); }
  };

  const btn = "inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-chip px-3 py-2 text-[13px] font-medium disabled:opacity-30";

  return (
    <div className="min-h-screen bg-panel text-panel-foreground lg:flex">
      {/* Sidebar */}
      <aside className="flex flex-col border-b border-panel-foreground/10 p-4 lg:h-screen lg:w-72 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between"><Link to="/"><Logo /></Link>
          <button className={btn} onClick={() => dispatch({ type: "openTab" })} aria-label="New tab"><Plus className="size-4" /></button>
        </div>
        <p className="mt-5 text-[12px] font-medium uppercase tracking-wider opacity-50">Live browser tabs · {liveTabs.length}</p>
        <p aria-live="polite" className="mt-1 text-[11px] opacity-50">{liveTabsStatus}</p>
        <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto">
          {liveTabs.map((browserTab) => (
            <li key={browserTab.id} className={`rounded-[10px] px-3 py-2 text-sm ${browserTab.active ? "bg-tile" : ""}`}>
              <div className="flex items-center gap-2">
                <Globe className={`size-3.5 shrink-0 ${browserTab.active ? "text-brand" : "opacity-50"}`} />
                <span className="min-w-0 flex-1 truncate" title={browserTab.title}>{browserTab.title}</span>
                {browserTab.active && <span className="text-[10px] text-brand">Active</span>}
              </div>
              <p className="truncate pl-[22px] text-[11px] opacity-50" title={browserTab.url}>{browserTab.url}</p>
            </li>
          ))}
          {!liveTabs.length && liveTabsStatus === "Connected to Chrome" && <li className="px-3 py-2 text-xs opacity-50">No open tabs found.</li>}
        </ul>

        <p className="mt-5 text-[12px] font-medium uppercase tracking-wider opacity-50">Session tabs · {state.tabs.length}</p>
        <ul className="mt-2 space-y-1 overflow-y-auto lg:flex-1">
          {state.tabs.map((t) => {
            const idx = state.tabs.indexOf(t);
            const on = t.id === state.activeTabId;
            return (
              <li key={t.id} className={`rounded-[10px] ${on ? "bg-tile" : ""}`}>
                {renaming === t.id ? (
                  <form className="p-2" onSubmit={(e) => { e.preventDefault(); dispatch({ type: "rename", tabId: t.id, title: new FormData(e.currentTarget).get("n") as string }); setRenaming(null); }}>
                    <input name="n" autoFocus defaultValue={tabTitle(state, t)} onBlur={() => setRenaming(null)} className="w-full rounded-md bg-chip px-2 py-1 text-sm outline-hidden" />
                  </form>
                ) : (
                  <button onClick={() => dispatch({ type: "switchTab", tabId: t.id })} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
                    {t.pinned ? <Pin className="size-3.5 shrink-0 text-brand" /> : <Globe className="size-3.5 shrink-0 opacity-50" />}
                    <span className="min-w-0 flex-1 truncate">{tabTitle(state, t)}</span>
                  </button>
                )}
                {on && renaming !== t.id && (
                  <div className="flex flex-wrap gap-1 px-2 pb-2">
                    {[
                      { i: Pin, l: t.pinned ? "Unpin" : "Pin", f: () => dispatch({ type: "pin", tabId: t.id }) },
                      { i: Pencil, l: "Rename", f: () => setRenaming(t.id) },
                      { i: Copy, l: "Duplicate", f: () => dispatch({ type: "duplicate", tabId: t.id }) },
                      { i: ChevronUp, l: "Move up", f: () => dispatch({ type: "reorder", from: idx, to: idx - 1 }) },
                      { i: ChevronDown, l: "Move down", f: () => dispatch({ type: "reorder", from: idx, to: idx + 1 }) },
                      { i: X, l: "Close", f: () => dispatch({ type: "closeTab", tabId: t.id }) },
                    ].map(({ i: I, l, f }) => (
                      <button key={l} title={l} aria-label={l} onClick={f} className="rounded-md bg-chip p-1.5 opacity-80"><I className="size-3.5" /></button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button className={`${btn} mt-3`} disabled={!state.closed.length} onClick={() => dispatch({ type: "reopenClosed" })}>
          <RotateCcw className="size-3.5" /> Reopen closed ({state.closed.length})
        </button>

        <p className="mt-5 text-[12px] font-medium uppercase tracking-wider opacity-50">Sessions</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button className={btn} onClick={() => { const n = prompt("Name this session", `Session ${r.saved.length + 1}`); if (n) r.save(n); }}><Save className="size-3.5" /> Save</button>
          <button className={btn} onClick={() => download("retrace-session.json", session)}><Download className="size-3.5" /> Export</button>
          <button className={btn} onClick={() => fileRef.current?.click()}><Upload className="size-3.5" /> Import</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
        </div>
        <ul className="mt-2 space-y-1 text-sm">
          {r.saved.map((s) => (
            <li key={s.name} className="flex items-center gap-2 rounded-[10px] bg-tile px-3 py-1.5">
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => r.load(s.session)}>{s.name}</button>
              <button aria-label={`Delete ${s.name}`} onClick={() => r.removeSaved(s.name)} className="opacity-50"><Trash2 className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Main */}
      <main className="min-w-0 flex-1 p-4 lg:h-screen lg:overflow-y-auto lg:p-6">
        <p className="mb-3 text-xs opacity-60">Search and browse with Chrome’s address bar. Live tabs appear in the sidebar; browser history remains in the extension panel. Session controls apply to the dashboard session.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex gap-2">
            <button className={btn} aria-label="Back in session" disabled={!canBack(tab)} onClick={() => dispatch({ type: "back" })}><ArrowLeft className="size-4" /></button>
            <button className={btn} aria-label="Forward in session" disabled={!canForward(tab)} onClick={() => dispatch({ type: "forward" })}><ArrowRight className="size-4" /></button>
          </div>
          <div className="flex gap-2">
            <button className={btn} aria-label="Undo" disabled={session.cursor === 0} onClick={() => travel("undo")}><Undo2 className="size-4" /></button>
            <button className={btn} aria-label="Redo" disabled={session.cursor >= session.timeline.length - 1} onClick={() => travel("redo")}><Redo2 className="size-4" /></button>
            <button className={btn} onClick={() => setTut(0)}><GraduationCap className="size-4" /> Tutorial</button>
          </div>
        </div>
        {r.lastError && <p role="alert" className="mt-3 rounded-[10px] bg-destructive/20 px-4 py-2 text-sm text-destructive">{r.lastError}</p>}

        {tut !== null && (
          <div className="mt-4 rounded-[14px] border border-brand/50 bg-brand/10 p-4">
            <p className="text-[12px] font-medium text-brand">Tutorial · step {Math.min(tut + 1, TUTORIAL.length)} of {TUTORIAL.length} — the forward-history wipe</p>
            <p className="mt-1 text-sm">{tut < TUTORIAL.length ? TUTORIAL[tut]?.say : "Done! Look at the tree: the Cat → Lion branch is still there."}</p>
            <div className="mt-3 flex gap-2">
              {tut === 0 && <button className={btn} onClick={() => r.reset()}>Start fresh</button>}
              {tut < TUTORIAL.length ? (
                <button className="rounded-[10px] bg-brand px-4 py-2 text-[13px] font-semibold" onClick={() => { const s = TUTORIAL[tut]; if (s) dispatch(s.action); setTut(tut + 1); }}>Do it</button>
              ) : null}
              <button className={btn} onClick={() => setTut(null)}>Close</button>
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="rounded-[22px] bg-tile/50 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">History tree</h2>
              <span className="truncate text-xs opacity-50">{tab ? tabTitle(state, tab) : ""} · step {tab ? tab.index + 1 : 0} of {tab?.stack.length ?? 0}</span>
            </div>
            <div className="mt-4">{tab && <HistoryTree state={state} tab={tab} />}</div>
          </section>

          <section className="rounded-[22px] bg-tile/50 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Consistency</h2>
              <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${allOk ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive"}`}>{allOk ? "All good" : "Problem found"}</span>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                  <span>{c.label}{c.detail ? <span className="block text-xs opacity-60">{c.detail}</span> : null}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs opacity-50">Back {canBack(tab) ? "available" : "unavailable"} · Forward {canForward(tab) ? "available" : "unavailable"}</p>
          </section>
        </div>

        <section className="mt-4 rounded-[22px] bg-tile/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><History className="size-4" /> Timeline & action log</h2>
            <div className="flex gap-2">
              <button className={btn} onClick={() => { if (!playing && session.cursor >= session.timeline.length - 1) travel(0); setPlaying(!playing); }}>
                {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} {playing ? "Pause" : "Replay"}
              </button>
              <button className={btn} onClick={() => download("retrace-log.json", session.log)}><Download className="size-3.5" /> Export log</button>
            </div>
          </div>
          <input type="range" aria-label="Time travel" min={0} max={session.timeline.length - 1} value={session.cursor} onChange={(e) => travel(Number(e.target.value))} className="mt-4 w-full accent-brand" />
          <p className="text-xs opacity-50">Moment {session.cursor} of {session.timeline.length - 1}</p>
          <ol className="mt-3 max-h-72 space-y-1 overflow-y-auto font-mono text-xs">
            {[...session.log].reverse().map((l) => (
              <li key={l.i} className={`grid grid-cols-[2.5rem_5.5rem_minmax(0,1fr)] gap-2 rounded-md px-2 py-1 ${l.ok ? "" : "bg-destructive/10 text-destructive"}`}>
                <span className="opacity-40">#{l.i}</span><span className="opacity-70">{l.action.type}</span><span className="truncate">{l.summary}</span>
              </li>
            ))}
            {!session.log.length && <li className="opacity-50">No actions yet. Import an extension session or start the tutorial.</li>}
          </ol>
        </section>
        <p className="mt-4 text-xs opacity-40">Session shortcuts: Alt+← back · Alt+→ forward · Alt+T new tab · Alt+W close · Alt+Shift+T reopen · Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z redo</p>
      </main>
    </div>
  );
}
