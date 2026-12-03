import { NEW_TAB, type State, type Tab } from "@/lib/retrace/engine";

function label(url: string) {
  if (url === NEW_TAB) return "New tab";
  try { const u = new URL(url); return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname); } catch { return url; }
}

export function HistoryTree({
  state,
  tab,
  onNodeSelect,
}: {
  state: State;
  tab: Tab;
  onNodeSelect?: (nodeId: string) => void;
}) {
  const path = new Set(tab.stack);
  const current = tab.stack[tab.index];
  const root = tab.stack[0];
  const render = (id: string, depth: number): React.ReactNode => {
    const n = state.nodes[id];
    if (!n) return null;
    const onPath = path.has(id);
    const isCur = id === current;
    const pos = tab.stack.indexOf(id);
    const ahead = onPath && pos > tab.index;
    return (
      <li key={id}>
        <div className="flex items-center gap-2 py-1" style={{ paddingLeft: depth * 18 }}>
          <span className={`size-2.5 shrink-0 rounded-full ${isCur ? "bg-brand ring-4 ring-brand/30" : onPath ? "bg-panel-foreground" : "border border-panel-foreground/40"}`} />
          {onNodeSelect ? (
            <button
              type="button"
              className={`min-w-0 truncate text-left text-sm hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${isCur ? "font-semibold text-brand" : onPath && !ahead ? "" : "opacity-50"}`}
              onClick={() => onNodeSelect(id)}
              title="Replay from this visit"
            >
              {label(n.url)}
            </button>
          ) : (
            <span className={`min-w-0 truncate text-sm ${isCur ? "font-semibold text-brand" : onPath && !ahead ? "" : "opacity-50"}`}>{label(n.url)}</span>
          )}
          {isCur && <span className="shrink-0 rounded-full bg-brand/20 px-2 text-[11px] text-brand">you are here</span>}
          {ahead && <span className="shrink-0 text-[11px] opacity-50">forward</span>}
          {!onPath && <span className="shrink-0 text-[11px] opacity-40">preserved branch</span>}
        </div>
        {n.children.length > 0 && <ul className="border-l border-panel-foreground/10" style={{ marginLeft: depth * 18 + 4 }}>{n.children.map((c) => render(c, 1))}</ul>}
      </li>
    );
  };
  return root ? <ul>{render(root, 0)}</ul> : null;
}
