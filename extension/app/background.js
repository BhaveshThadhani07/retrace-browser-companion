//#region src/lib/retrace/engine.ts
const NEW_TAB = "about:newtab";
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
const clone = (s) => structuredClone(s);
const nid = (s, p) => `${p}${++s.seq}`;
function addNode(s, url, parent, now) {
	const id = nid(s, "n");
	s.nodes[id] = {
		id,
		url,
		parent,
		children: [],
		at: now
	};
	if (parent) s.nodes[parent]?.children.push(id);
	return id;
}
function createState(now = Date.now(), firstUrl = NEW_TAB) {
	const s = {
		tabs: [],
		activeTabId: null,
		nodes: {},
		closed: [],
		seq: 0
	};
	const n = addNode(s, firstUrl, null, now);
	const id = nid(s, "t");
	s.tabs.push({
		id,
		pinned: false,
		stack: [n],
		index: 0
	});
	s.activeTabId = id;
	return s;
}
const currentUrl = (s, t) => s.nodes[t.stack[t.index] ?? ""]?.url ?? "";
const canBack = (t) => !!t && t.index > 0;
const canForward = (t) => !!t && t.index < t.stack.length - 1;
function tabTitle(s, t) {
	if (t.title) return t.title;
	const u = currentUrl(s, t);
	if (u === "about:newtab") return "New tab";
	try {
		return new URL(u).hostname.replace(/^www\./, "");
	} catch {
		return u;
	}
}
const fail = (state, error) => ({
	state,
	ok: false,
	error,
	summary: error
});
function apply(prev, a, now = Date.now()) {
	const s = clone(prev);
	const pick = (id) => s.tabs.find((t) => t.id === (id ?? s.activeTabId));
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
			return {
				state: s,
				ok: true,
				summary: `Visited ${url}${wiped ? ` (forward history of ${wiped} cleared, branch kept in tree)` : ""}`
			};
		}
		case "back": {
			const t = pick(a.tabId);
			if (!t) return fail(prev, "That tab does not exist");
			if (!canBack(t)) return fail(prev, "Already at the start, nothing to go back to");
			t.index--;
			return {
				state: s,
				ok: true,
				summary: `Back to ${currentUrl(s, t)}`
			};
		}
		case "forward": {
			const t = pick(a.tabId);
			if (!t) return fail(prev, "That tab does not exist");
			if (!canForward(t)) return fail(prev, "Already at the end, nothing to go forward to");
			t.index++;
			return {
				state: s,
				ok: true,
				summary: `Forward to ${currentUrl(s, t)}`
			};
		}
		case "openTab": {
			let url = NEW_TAB;
			if (a.url !== void 0 && a.url !== "about:newtab") {
				const r = normalizeUrl(a.url);
				if (!r.url) return fail(prev, r.error ?? "Invalid URL");
				url = r.url;
			}
			if (a.id && s.tabs.some((t) => t.id === a.id)) return fail(prev, "Tab already exists");
			const id = a.id ?? nid(s, "t");
			s.tabs.push({
				id,
				pinned: false,
				stack: [addNode(s, url, null, now)],
				index: 0
			});
			s.activeTabId = id;
			return {
				state: s,
				ok: true,
				summary: `Opened tab${url === "about:newtab" ? "" : ` at ${url}`}`
			};
		}
		case "switchTab": {
			const t = pick(a.tabId);
			if (!t || !a.tabId) return fail(prev, "That tab does not exist");
			s.activeTabId = t.id;
			return {
				state: s,
				ok: true,
				summary: `Switched to ${tabTitle(s, t)}`
			};
		}
		case "closeTab": {
			const i = s.tabs.findIndex((t) => t.id === (a.tabId ?? s.activeTabId));
			const t = s.tabs[i];
			if (!t) return fail(prev, "That tab does not exist");
			if (s.tabs.length === 1) return fail(prev, "Can't close the last tab");
			s.tabs.splice(i, 1);
			s.closed = [t, ...s.closed].slice(0, 20);
			if (s.activeTabId === t.id) s.activeTabId = (s.tabs[i] ?? s.tabs[i - 1])?.id ?? null;
			return {
				state: s,
				ok: true,
				summary: `Closed ${tabTitle(prev, t)}`
			};
		}
		case "reopenClosed": {
			const [t, ...rest] = s.closed;
			if (!t) return fail(prev, "No closed tabs to reopen");
			s.closed = rest;
			s.tabs.push(t);
			s.activeTabId = t.id;
			return {
				state: s,
				ok: true,
				summary: `Reopened ${tabTitle(s, t)}`
			};
		}
		case "pin": {
			const t = pick(a.tabId);
			if (!t) return fail(prev, "That tab does not exist");
			t.pinned = !t.pinned;
			s.tabs = [...s.tabs.filter((x) => x.pinned), ...s.tabs.filter((x) => !x.pinned)];
			return {
				state: s,
				ok: true,
				summary: `${t.pinned ? "Pinned" : "Unpinned"} ${tabTitle(s, t)}`
			};
		}
		case "rename": {
			const t = pick(a.tabId);
			if (!t) return fail(prev, "That tab does not exist");
			const title = a.title.trim();
			if (title) t.title = title;
			else delete t.title;
			return {
				state: s,
				ok: true,
				summary: title ? `Renamed tab to "${title}"` : "Reset tab name"
			};
		}
		case "duplicate": {
			const t = pick(a.tabId);
			if (!t) return fail(prev, "That tab does not exist");
			const copy = {
				...structuredClone(t),
				id: nid(s, "t")
			};
			s.tabs.splice(s.tabs.indexOf(t) + 1, 0, copy);
			s.activeTabId = copy.id;
			return {
				state: s,
				ok: true,
				summary: `Duplicated ${tabTitle(s, t)}`
			};
		}
		case "reorder": {
			const { from, to } = a;
			if (from < 0 || to < 0 || from >= s.tabs.length || to >= s.tabs.length) return fail(prev, "Tab position out of range");
			const [t] = s.tabs.splice(from, 1);
			if (t) s.tabs.splice(to, 0, t);
			return {
				state: s,
				ok: true,
				summary: "Reordered tabs"
			};
		}
	}
}
/** Map a real browser navigation (extension) onto engine actions. */
function recordNavigation(s, tabId, url, now = Date.now()) {
	let t = s.tabs.find((x) => x.id === tabId);
	if (!t) {
		s = apply(s, {
			type: "openTab",
			id: tabId
		}, now).state;
		t = s.tabs.find((x) => x.id === tabId);
	}
	if (!t) return fail(s, "That tab does not exist");
	const at = (i) => s.nodes[t.stack[i] ?? ""]?.url;
	if (at(t.index) === url) return {
		state: s,
		ok: true,
		summary: "Reload"
	};
	if (at(t.index) === "about:newtab" && t.stack.length === 1) {
		const ns = clone(s);
		const nt = ns.tabs.find((x) => x.id === tabId);
		const n = ns.nodes[nt.stack[0]];
		if (n) n.url = url;
		return {
			state: ns,
			ok: true,
			summary: `Visited ${url}`
		};
	}
	if (at(t.index - 1) === url) return apply(s, {
		type: "back",
		tabId
	}, now);
	if (at(t.index + 1) === url) return apply(s, {
		type: "forward",
		tabId
	}, now);
	return apply(s, {
		type: "visit",
		url,
		tabId
	}, now);
}
//#endregion
//#region extension/src/background.ts
let state = null;
let log = [];
let queue = Promise.resolve();
async function load() {
	if (state) return;
	const d = await chrome.storage.local.get(["state", "log"]);
	state = d["state"] ?? null;
	log = d["log"] ?? [];
	if (!state) {
		const tabs = await chrome.tabs.query({});
		state = createState();
		const first = state.tabs[0].id;
		for (const t of tabs) if (t.id !== void 0) state = recordNavigation(state, String(t.id), t.url || "about:newtab").state;
		if (tabs.length) state = apply(state, {
			type: "closeTab",
			tabId: first
		}).state;
		const act = tabs.find((t) => t.active);
		if (act?.id !== void 0) state = apply(state, {
			type: "switchTab",
			tabId: String(act.id)
		}).state;
		await chrome.storage.local.set({
			state,
			log
		});
	}
}
function run(fn, type) {
	queue = queue.then(async () => {
		await load();
		const r = fn(state);
		state = r.state;
		const i = (log[log.length - 1]?.i ?? 0) + 1;
		log = [...log, {
			i,
			at: Date.now(),
			action: { type },
			ok: r.ok,
			summary: r.summary
		}].slice(-1e3);
		await chrome.storage.local.set({
			state,
			log
		});
	});
}
const act = (a) => run((s) => apply(s, a), a.type);
const recordBrowserNavigation = (d) => {
	if (d.frameId !== 0) return;
	run((s) => recordNavigation(s, String(d.tabId), d.url), d.transitionQualifiers.includes("forward_back") ? "back/forward" : d.transitionType === "reload" ? "reload" : "visit");
};
chrome.webNavigation.onCommitted.addListener(recordBrowserNavigation);
chrome.webNavigation.onHistoryStateUpdated.addListener(recordBrowserNavigation);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(recordBrowserNavigation);
chrome.tabs.onCreated.addListener((t) => {
	if (t.id !== void 0) act({
		type: "openTab",
		id: String(t.id)
	});
});
chrome.tabs.onActivated.addListener((i) => act({
	type: "switchTab",
	tabId: String(i.tabId)
}));
chrome.tabs.onRemoved.addListener((id) => run((s) => {
	const result = apply(s, {
		type: "closeTab",
		tabId: String(id)
	});
	return result.ok ? result : {
		state: s,
		ok: true,
		summary: `Closed browser tab ${id}`
	};
}, "closeTab"));
chrome.action.onClicked.addListener((t) => {
	if (t.windowId !== void 0) chrome.sidePanel.open({ windowId: t.windowId });
});
chrome.commands.onCommand.addListener(async (cmd) => {
	const [t] = await chrome.tabs.query({
		active: true,
		currentWindow: true
	});
	if (t?.id === void 0) return;
	if (cmd === "go-back") chrome.tabs.goBack(t.id).catch(() => act({
		type: "back",
		tabId: String(t.id)
	}));
	if (cmd === "go-forward") chrome.tabs.goForward(t.id).catch(() => act({
		type: "forward",
		tabId: String(t.id)
	}));
});
chrome.runtime.onMessage.addListener((m, sender, sendResponse) => {
	if (m.type === "dashboard:getLiveTabs") {
		if (!sender.url?.startsWith(`http://localhost:8080/`)) {
			sendResponse({ error: "Dashboard origin is not allowed." });
			return;
		}
		(async () => {
			await load();
			await queue;
			sendResponse({
				tabs: (await chrome.tabs.query({})).flatMap((tab) => tab.id === void 0 ? [] : [{
					id: tab.id,
					title: tab.title || tab.url || "Untitled tab",
					url: tab.url ?? "",
					active: tab.active,
					pinned: tab.pinned
				}]),
				activities: log.map(({ i, ...entry }) => ({
					id: i,
					...entry
				}))
			});
		})().catch((error) => {
			sendResponse({ error: error instanceof Error ? error.message : String(error) });
		});
		return true;
	}
	if (m.type === "initialize") {
		load().then(() => sendResponse(true));
		return true;
	}
	if (m.type === "reset") {
		state = null;
		log = [];
		chrome.storage.local.clear().then(load);
	}
});
//#endregion
