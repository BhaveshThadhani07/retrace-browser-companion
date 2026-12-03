function normalizeUrl(raw) {
	const s = raw.trim();
	if (!s) return { error: "URL is empty" };
	if (s === "about:newtab") return { url: s };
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
const activeTab = (s) => s.tabs.find((t) => t.id === s.activeTabId);
const canBack = (t) => !!t && t.index > 0;
const canForward = (t) => !!t && t.index < t.stack.length - 1;
/** Runs after every action. All checks must pass. */
function check(s) {
	const out = [];
	const push = (id, label, bad) => out.push(bad.length ? {
		id,
		label,
		ok: false,
		detail: bad.join("; ")
	} : {
		id,
		label,
		ok: true
	});
	push("tabs", "At least one tab is open", s.tabs.length ? [] : ["no tabs"]);
	push("active", "Active tab is valid", s.tabs.some((t) => t.id === s.activeTabId) ? [] : [`active tab ${s.activeTabId} not found`]);
	push("index", "History index in bounds", s.tabs.filter((t) => t.index < 0 || t.index >= t.stack.length).map((t) => t.id));
	push("entries", "No invalid entries", s.tabs.flatMap((t) => t.stack.filter((n) => {
		const u = s.nodes[n]?.url;
		return !u || u !== "about:newtab" && !normalizeUrl(u).url;
	}).map((n) => `${t.id}:${n}`)));
	push("chain", "History is one unbroken path", s.tabs.filter((t) => t.stack.some((n, i) => i > 0 && s.nodes[n]?.parent !== t.stack[i - 1])).map((t) => t.id));
	const ids = s.tabs.map((t) => t.id);
	push("unique", "Tab ids are unique", ids.filter((id, i) => ids.indexOf(id) !== i));
	const a = activeTab(s);
	push("nav", "Back/forward availability correct", a && (canBack(a) !== a.index > 0 || canForward(a) !== a.index < a.stack.length - 1) ? ["mismatch"] : []);
	return out;
}
//#endregion
//#region extension/src/sidepanel.ts
const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let current = null;
function tree(s, id, path, cur) {
	const n = s.nodes[id];
	if (!n) return "";
	return `<li><span class="${id === cur ? "cur" : path.has(id) ? "on" : "off"}">${esc(n.url.replace(/^https?:\/\/(www\.)?/, ""))}</span>${n.children.length ? `<ul>${n.children.map((c) => tree(s, c, path, cur)).join("")}</ul>` : ""}</li>`;
}
async function render() {
	try {
		if ((await chrome.storage.local.get("recordingConsent"))["recordingConsent"] !== true) {
			current = null;
			$("consent").hidden = false;
			$("dashboard").hidden = true;
			$("status").textContent = "Local browser activity recording is off.";
			return;
		}
		$("consent").hidden = true;
		$("dashboard").hidden = false;
		const [d, tabs, history] = await Promise.all([
			chrome.storage.local.get(["state", "log"]),
			chrome.tabs.query({}),
			chrome.history.search({
				text: "",
				maxResults: 100
			})
		]);
		if (!d["state"]) {
			$("status").textContent = "Loading browser data…";
			await chrome.runtime.sendMessage({ type: "initialize" });
			return;
		}
		current = {
			state: d["state"],
			log: d["log"] ?? []
		};
		const s = current.state;
		const t = activeTab(s);
		$("status").textContent = "Use your browser’s address bar to search. Your browser data stays on this device.";
		$("tabs").innerHTML = tabs.filter((x) => x.id !== void 0).map((x) => `<li data-id="${x.id}" class="${String(x.id) === s.activeTabId ? "act" : ""}"><span>${esc(x.title || x.url || "Untitled tab")}</span><small>${esc(x.url || "")}</small></li>`).join("");
		$("hist").innerHTML = history.map((x) => `<li data-url="${esc(x.url ?? "")}"><span>${esc(x.title || x.url || "Untitled page")}</span><small>${esc(x.url || "")}${x.lastVisitTime ? ` · ${new Date(x.lastVisitTime).toLocaleString()}` : ""}</small></li>`).join("") || "<li style='opacity:.5'>No browser history found.</li>";
		$("tree").innerHTML = t && t.stack[0] ? `<ul>${tree(s, t.stack[0], new Set(t.stack), t.stack[t.index] ?? "")}</ul>` : "";
		$("checks").innerHTML = check(s).map((c) => `<li class="${c.ok ? "ok" : "bad"}">${c.ok ? "✓" : "✗"} ${c.label}</li>`).join("");
		$("back").disabled = !canBack(t);
		$("fwd").disabled = !canForward(t);
		$("log").innerHTML = [...current.log].reverse().slice(0, 60).map((l) => `<li class="${l.ok ? "" : "bad"}"><b>${l.action.type}</b> ${esc(l.summary)}</li>`).join("");
	} catch (error) {
		$("status").textContent = `Unable to read browser data: ${error instanceof Error ? error.message : String(error)}`;
	}
}
async function sendRecordingControl(type) {
	const response = await chrome.runtime.sendMessage({ type });
	if (response?.ok !== true) throw new Error(typeof response?.error === "string" ? response.error : "The recording setting could not be changed.");
}
chrome.storage.onChanged.addListener(() => void render());
chrome.tabs.onCreated.addListener(() => void render());
chrome.tabs.onUpdated.addListener(() => void render());
chrome.tabs.onRemoved.addListener(() => void render());
chrome.history.onVisited.addListener(() => void render());
chrome.history.onVisitRemoved.addListener(() => void render());
$("enable-recording").addEventListener("click", async () => {
	const button = $("enable-recording");
	button.disabled = true;
	try {
		await sendRecordingControl("enableRecording");
		await render();
	} catch (error) {
		$("status").textContent = `Unable to enable recording: ${error instanceof Error ? error.message : String(error)}`;
	} finally {
		button.disabled = false;
	}
});
$("disable-recording").addEventListener("click", async () => {
	if (!confirm("Stop recording and erase Retrace’s locally saved browser activity?")) return;
	try {
		await sendRecordingControl("disableRecording");
		await render();
	} catch (error) {
		$("status").textContent = `Unable to stop recording: ${error instanceof Error ? error.message : String(error)}`;
	}
});
$("tabs").addEventListener("click", (e) => {
	const id = e.target.dataset["id"];
	if (id) chrome.tabs.update(Number(id), { active: true });
});
$("hist").addEventListener("click", (e) => {
	const u = e.target.dataset["url"];
	if (u) chrome.tabs.create({ url: u });
});
const activeId = () => Number(current?.state.activeTabId);
$("back").addEventListener("click", () => void chrome.tabs.goBack(activeId()));
$("fwd").addEventListener("click", () => void chrome.tabs.goForward(activeId()));
$("export").addEventListener("click", () => {
	if (!current) return;
	const a = document.createElement("a");
	a.href = URL.createObjectURL(new Blob([JSON.stringify({
		timeline: [current.state],
		cursor: 0,
		log: current.log
	}, null, 2)], { type: "application/json" }));
	a.download = "retrace-session.json";
	a.click();
});
$("reset").addEventListener("click", async () => {
	if (!confirm("Clear the recorded trail?")) return;
	try {
		await sendRecordingControl("reset");
		await render();
	} catch (error) {
		$("status").textContent = `Unable to clear the recorded trail: ${error instanceof Error ? error.message : String(error)}`;
	}
});
render();
//#endregion
