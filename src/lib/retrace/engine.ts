// Retrace core engine: pure, framework-free. Shared by the web dashboard and the Chrome extension.
export interface HNode { id: string; url: string; parent: string | null; children: string[]; at: number }
export interface Tab { id: string; title?: string; pinned: boolean; stack: string[]; index: number }
export interface State { tabs: Tab[]; activeTabId: string | null; nodes: Record<string, HNode>; closed: Tab[]; seq: number }

export type Action =
  | { type: "visit"; url: string; tabId?: string }
  | { type: "back"; tabId?: string }
  | { type: "forward"; tabId?: string }
  | { type: "openTab"; url?: string; id?: string }
  | { type: "switchTab"; tabId: string }
  | { type: "closeTab"; tabId?: string }
  | { type: "reopenClosed" }
  | { type: "pin"; tabId: string }
  | { type: "rename"; tabId: string; title: string }
  | { type: "duplicate"; tabId: string }
  | { type: "reorder"; from: number; to: number };

export type BrowserReplayAction =
  | Action
  | { type: "navigate"; tabId: string; url: string }
  | { type: "setPinned"; tabId: string; pinned: boolean };

export interface Result { state: State; ok: boolean; error?: string; summary: string }
export interface Check { id: string; label: string; ok: boolean; detail?: string }

export const NEW_TAB = "about:newtab";

export function normalizeUrl(raw: string): { url?: string; error?: string } {
  const s = raw.trim();
  if (!s) return { error: "URL is empty" };
  if (s === NEW_TAB) return { url: s };
  if (/\s/.test(s)) return { error: `"${s}" is not a valid URL` };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) && u.protocol !== "chrome:" && u.protocol !== "file:") return { error: `Unsupported protocol ${u.protocol}` };
    if (/^https?:$/.test(u.protocol) && !(u.hostname.includes(".") || u.hostname === "localhost")) return { error: `"${s}" is not a valid URL` };
    return { url: u.toString() };
  } catch {
    return { error: `"${s}" is not a valid URL` };
  }
}

const clone = (s: State): State => structuredClone(s);
const nid = (s: State, p: string) => `${p}${++s.seq}`;

export function createEmptyState(): State {
  return { tabs: [], activeTabId: null, nodes: {}, closed: [], seq: 0 };
}

function addNode(s: State, url: string, parent: string | null, now: number): string {
  const id = nid(s, "n");
  s.nodes[id] = { id, url, parent, children: [], at: now };
  if (parent) s.nodes[parent]?.children.push(id);
  return id;
}

export function createState(now = Date.now(), firstUrl = NEW_TAB): State {
  const s = createEmptyState();
  const n = addNode(s, firstUrl, null, now);
  const id = nid(s, "t");
  s.tabs.push({ id, pinned: false, stack: [n], index: 0 });
  s.activeTabId = id;
  return s;
}

export const currentUrl = (s: State, t: Tab) => s.nodes[t.stack[t.index] ?? ""]?.url ?? "";
export const activeTab = (s: State) => s.tabs.find((t) => t.id === s.activeTabId);
export const canBack = (t?: Tab) => !!t && t.index > 0;
export const canForward = (t?: Tab) => !!t && t.index < t.stack.length - 1;
export function tabTitle(s: State, t: Tab): string {
  if (t.title) return t.title;
  const u = currentUrl(s, t);
  if (u === NEW_TAB) return "New tab";
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; }
}

const fail = (state: State, error: string): Result => ({ state, ok: false, error, summary: error });

export function apply(prev: State, a: Action, now = Date.now()): Result {
  const s = clone(prev);
  const pick = (id?: string) => s.tabs.find((t) => t.id === (id ?? s.activeTabId));
  switch (a.type) {
    case "visit": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      const { url, error } = normalizeUrl(a.url);
      if (!url) return fail(prev, error ?? "Invalid URL");
      const wiped = t.stack.length - 1 - t.index;
      const n = addNode(s, url, t.stack[t.index] ?? null, now);
      t.stack = [...t.stack.slice(0, t.index + 1), n];
      t.index = t.stack.length - 1;
      return { state: s, ok: true, summary: `Visited ${url}${wiped ? ` (forward history of ${wiped} cleared, branch kept in tree)` : ""}` };
    }
    case "back": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      if (!canBack(t)) return fail(prev, "Already at the start, nothing to go back to");
      t.index--;
      return { state: s, ok: true, summary: `Back to ${currentUrl(s, t)}` };
    }
    case "forward": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      if (!canForward(t)) return fail(prev, "Already at the end, nothing to go forward to");
      t.index++;
      return { state: s, ok: true, summary: `Forward to ${currentUrl(s, t)}` };
    }
    case "openTab": {
      let url = NEW_TAB;
      if (a.url !== undefined && a.url !== NEW_TAB) {
        const r = normalizeUrl(a.url);
        if (!r.url) return fail(prev, r.error ?? "Invalid URL");
        url = r.url;
      }
      if (a.id && s.tabs.some((t) => t.id === a.id)) return fail(prev, "Tab already exists");
      const id = a.id ?? nid(s, "t");
      s.tabs.push({ id, pinned: false, stack: [addNode(s, url, null, now)], index: 0 });
      s.activeTabId = id;
      return { state: s, ok: true, summary: `Opened tab${url === NEW_TAB ? "" : ` at ${url}`}` };
    }
    case "switchTab": {
      const t = pick(a.tabId);
      if (!t || !a.tabId) return fail(prev, "That tab does not exist");
      s.activeTabId = t.id;
      return { state: s, ok: true, summary: `Switched to ${tabTitle(s, t)}` };
    }
    case "closeTab": {
      const i = s.tabs.findIndex((t) => t.id === (a.tabId ?? s.activeTabId));
      const t = s.tabs[i];
      if (!t) return fail(prev, "That tab does not exist");
      if (s.tabs.length === 1) return fail(prev, "Can't close the last tab");
      s.tabs.splice(i, 1);
      s.closed = [t, ...s.closed].slice(0, 20);
      if (s.activeTabId === t.id) s.activeTabId = (s.tabs[i] ?? s.tabs[i - 1])?.id ?? null;
      return { state: s, ok: true, summary: `Closed ${tabTitle(prev, t)}` };
    }
    case "reopenClosed": {
      const [t, ...rest] = s.closed;
      if (!t) return fail(prev, "No closed tabs to reopen");
      s.closed = rest;
      s.tabs.push(t);
      s.activeTabId = t.id;
      return { state: s, ok: true, summary: `Reopened ${tabTitle(s, t)}` };
    }
    case "pin": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      t.pinned = !t.pinned;
      s.tabs = [...s.tabs.filter((x) => x.pinned), ...s.tabs.filter((x) => !x.pinned)];
      return { state: s, ok: true, summary: `${t.pinned ? "Pinned" : "Unpinned"} ${tabTitle(s, t)}` };
    }
    case "rename": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      const title = a.title.trim();
      if (title) t.title = title; else delete t.title;
      return { state: s, ok: true, summary: title ? `Renamed tab to "${title}"` : "Reset tab name" };
    }
    case "duplicate": {
      const t = pick(a.tabId);
      if (!t) return fail(prev, "That tab does not exist");
      const copy: Tab = { ...structuredClone(t), id: nid(s, "t") };
      s.tabs.splice(s.tabs.indexOf(t) + 1, 0, copy);
      s.activeTabId = copy.id;
      return { state: s, ok: true, summary: `Duplicated ${tabTitle(s, t)}` };
    }
    case "reorder": {
      const { from, to } = a;
      if (from < 0 || to < 0 || from >= s.tabs.length || to >= s.tabs.length) return fail(prev, "Tab position out of range");
      const [t] = s.tabs.splice(from, 1);
      if (t) s.tabs.splice(to, 0, t);
      return { state: s, ok: true, summary: "Reordered tabs" };
    }
  }
}

/** Runs after every action. All checks must pass. */
export function check(s: State): Check[] {
  const out: Check[] = [];
  const push = (id: string, label: string, bad: string[]) =>
    out.push(bad.length ? { id, label, ok: false, detail: bad.join("; ") } : { id, label, ok: true });
  push("tabs", "At least one tab is open", s.tabs.length ? [] : ["no tabs"]);
  push("active", "Active tab is valid", s.tabs.some((t) => t.id === s.activeTabId) ? [] : [`active tab ${s.activeTabId} not found`]);
  push("index", "History index in bounds", s.tabs.filter((t) => t.index < 0 || t.index >= t.stack.length).map((t) => t.id));
  push("entries", "No invalid entries", s.tabs.flatMap((t) => t.stack.filter((n) => { const u = s.nodes[n]?.url; return !u || (u !== NEW_TAB && !normalizeUrl(u).url); }).map((n) => `${t.id}:${n}`)));
  push("chain", "History is one unbroken path", s.tabs.filter((t) => t.stack.some((n, i) => i > 0 && s.nodes[n]?.parent !== t.stack[i - 1])).map((t) => t.id));
  const ids = s.tabs.map((t) => t.id);
  push("unique", "Tab ids are unique", ids.filter((id, i) => ids.indexOf(id) !== i));
  const a = activeTab(s);
  push("nav", "Back/forward availability correct", a && (canBack(a) !== a.index > 0 || canForward(a) !== a.index < a.stack.length - 1) ? ["mismatch"] : []);
  return out;
}

/** Map a real browser navigation (extension) onto engine actions. */
export function recordNavigation(s: State, tabId: string, url: string, now = Date.now()): Result {
  let t = s.tabs.find((x) => x.id === tabId);
  if (!t) {
    const r = apply(s, { type: "openTab", id: tabId }, now);
    s = r.state; t = s.tabs.find((x) => x.id === tabId);
  }
  if (!t) return fail(s, "That tab does not exist");
  const at = (i: number) => s.nodes[t!.stack[i] ?? ""]?.url;
  if (at(t.index) === url) return { state: s, ok: true, summary: "Reload" };
  if (at(t.index) === NEW_TAB && t.stack.length === 1) {
    const ns = clone(s); const nt = ns.tabs.find((x) => x.id === tabId)!;
    const n = ns.nodes[nt.stack[0]!]; if (n) n.url = url;
    return { state: ns, ok: true, summary: `Visited ${url}` };
  }
  if (at(t.index - 1) === url) return apply(s, { type: "back", tabId }, now);
  if (at(t.index + 1) === url) return apply(s, { type: "forward", tabId }, now);
  return apply(s, { type: "visit", url, tabId }, now);
}

export function applyBrowserReplayAction(s: State, action: BrowserReplayAction, now = Date.now()): Result {
  if (action.type === "navigate") return recordNavigation(s, action.tabId, action.url, now);
  if (action.type === "setPinned") {
    const next = clone(s);
    const tab = next.tabs.find((item) => item.id === action.tabId);
    if (!tab) return fail(s, "That tab does not exist");
    tab.pinned = action.pinned;
    next.tabs = [...next.tabs.filter((item) => item.pinned), ...next.tabs.filter((item) => !item.pinned)];
    return { state: next, ok: true, summary: `${action.pinned ? "Pinned" : "Unpinned"} ${tabTitle(next, tab)}` };
  }
  if (action.type !== "closeTab") return apply(s, action, now);

  const next = clone(s);
  const i = next.tabs.findIndex((tab) => tab.id === (action.tabId ?? next.activeTabId));
  if (i < 0) return fail(s, "That tab does not exist");
  const [tab] = next.tabs.splice(i, 1);
  if (!tab) return fail(s, "That tab does not exist");

  next.closed = [tab, ...next.closed].slice(0, 20);
  if (next.activeTabId === tab.id) next.activeTabId = (next.tabs[i] ?? next.tabs[i - 1])?.id ?? null;
  return { state: next, ok: true, summary: `Closed ${tabTitle(s, tab)}` };
}
