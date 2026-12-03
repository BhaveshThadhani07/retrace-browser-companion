import { activeTab, canBack, canForward, check, currentUrl, tabTitle, type State } from "../../src/lib/retrace/engine";

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let current: { state: State; log: { i: number; action: { type: string }; ok: boolean; summary: string }[] } | null = null;

function tree(s: State, id: string, path: Set<string>, cur: string): string {
  const n = s.nodes[id]; if (!n) return "";
  const cls = id === cur ? "cur" : path.has(id) ? "on" : "off";
  return `<li><span class="${cls}">${esc(n.url.replace(/^https?:\/\/(www\.)?/, ""))}</span>${n.children.length ? `<ul>${n.children.map((c) => tree(s, c, path, cur)).join("")}</ul>` : ""}</li>`;
}

async function render() {
  try {
    const [d, tabs, history] = await Promise.all([
      chrome.storage.local.get(["state", "log"]),
      chrome.tabs.query({}),
      chrome.history.search({ text: "", maxResults: 100 }),
    ]);
    if (!d["state"]) {
      $("status").textContent = "Loading browser data…";
      await chrome.runtime.sendMessage({ type: "initialize" });
      return;
    }
    current = { state: d["state"] as State, log: (d["log"] as never) ?? [] };
    const s = current.state; const t = activeTab(s);
    $("status").textContent = "Use your browser’s address bar to search. Your browser data stays on this device.";
    $("tabs").innerHTML = tabs.filter((x) => x.id !== undefined).map((x) =>
      `<li data-id="${x.id}" class="${String(x.id) === s.activeTabId ? "act" : ""}"><span>${esc(x.title || x.url || "Untitled tab")}</span><small>${esc(x.url || "")}</small></li>`,
    ).join("");
    $("hist").innerHTML = history.map((x) =>
      `<li data-url="${esc(x.url ?? "")}"><span>${esc(x.title || x.url || "Untitled page")}</span><small>${esc(x.url || "")}${x.lastVisitTime ? ` · ${new Date(x.lastVisitTime).toLocaleString()}` : ""}</small></li>`,
    ).join("") || "<li style='opacity:.5'>No browser history found.</li>";
    $("tree").innerHTML = t && t.stack[0] ? `<ul>${tree(s, t.stack[0], new Set(t.stack), t.stack[t.index] ?? "")}</ul>` : "";
    $("checks").innerHTML = check(s).map((c) => `<li class="${c.ok ? "ok" : "bad"}">${c.ok ? "✓" : "✗"} ${c.label}</li>`).join("");
    ($("back") as HTMLButtonElement).disabled = !canBack(t);
    ($("fwd") as HTMLButtonElement).disabled = !canForward(t);
    $("log").innerHTML = [...current.log].reverse().slice(0, 60).map((l) => `<li class="${l.ok ? "" : "bad"}"><b>${l.action.type}</b> ${esc(l.summary)}</li>`).join("");
  } catch (error) {
    $("status").textContent = `Unable to read browser data: ${error instanceof Error ? error.message : String(error)}`;
  }
}

chrome.storage.onChanged.addListener(() => void render());
chrome.tabs.onCreated.addListener(() => void render());
chrome.tabs.onUpdated.addListener(() => void render());
chrome.tabs.onRemoved.addListener(() => void render());
chrome.history.onVisited.addListener(() => void render());
chrome.history.onVisitRemoved.addListener(() => void render());
$("tabs").addEventListener("click", (e) => { const id = (e.target as HTMLElement).dataset["id"]; if (id) void chrome.tabs.update(Number(id), { active: true }); });
$("hist").addEventListener("click", (e) => { const u = (e.target as HTMLElement).dataset["url"]; if (u) void chrome.tabs.create({ url: u }); });
const activeId = () => Number(current?.state.activeTabId);
$("back").addEventListener("click", () => void chrome.tabs.goBack(activeId()));
$("fwd").addEventListener("click", () => void chrome.tabs.goForward(activeId()));
$("export").addEventListener("click", () => {
  if (!current) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ timeline: [current.state], cursor: 0, log: current.log }, null, 2)], { type: "application/json" }));
  a.download = "retrace-session.json"; a.click();
});
$("reset").addEventListener("click", () => { if (confirm("Clear the recorded trail?")) void chrome.runtime.sendMessage({ type: "reset" }); });
void render();
