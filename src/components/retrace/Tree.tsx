import { Globe } from "lucide-react";
import { NEW_TAB, type HNode, type State, type Tab } from "@/lib/retrace/engine";

const NODE_WIDTH = 280;
const NODE_HEIGHT = 76;
const COLUMN_GAP = 80;
const ROW_GAP = 44;
const CANVAS_PADDING = 32;

interface PositionedNode {
  id: string;
  node: HNode;
  depth: number;
  x: number;
  y: number;
}

interface TreeLayout {
  nodes: PositionedNode[];
  width: number;
  height: number;
}

function label(url: string) {
  if (url === NEW_TAB) return "New tab";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "") + (parsed.pathname === "/" ? "" : parsed.pathname);
  } catch {
    return url;
  }
}

function layoutTree(state: State, rootId: string): TreeLayout {
  const positions = new Map<string, PositionedNode>();
  const visited = new Set<string>();
  let leafIndex = 0;
  let maxDepth = 0;

  const place = (id: string, depth: number): PositionedNode | undefined => {
    const existing = positions.get(id);
    if (existing) return existing;
    if (visited.has(id)) return undefined;
    visited.add(id);

    const node = state.nodes[id];
    if (!node) return undefined;
    const children = node.children
      .map((childId) => place(childId, depth + 1))
      .filter((child): child is PositionedNode => child !== undefined);
    const y = children.length
      ? children.reduce((total, child) => total + child.y, 0) / children.length
      : CANVAS_PADDING + NODE_HEIGHT / 2 + leafIndex++ * (NODE_HEIGHT + ROW_GAP);
    const position: PositionedNode = {
      id,
      node,
      depth,
      x: CANVAS_PADDING + depth * (NODE_WIDTH + COLUMN_GAP),
      y,
    };
    positions.set(id, position);
    maxDepth = Math.max(maxDepth, depth);
    return position;
  };

  place(rootId, 0);

  const leafCount = Math.max(leafIndex, 1);
  return {
    nodes: [...positions.values()],
    width: CANVAS_PADDING * 2 + (maxDepth + 1) * NODE_WIDTH + maxDepth * COLUMN_GAP,
    height: CANVAS_PADDING * 2 + leafCount * NODE_HEIGHT + (leafCount - 1) * ROW_GAP,
  };
}

function descendants(state: State, rootId: string): string[] {
  const result: string[] = [];
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const node = state.nodes[id];
    if (!node) return;
    result.push(id);
    node.children.forEach(visit);
  };
  visit(rootId);
  return result;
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
  const rootId = tab.stack[0];
  if (!rootId) return null;

  const layout = layoutTree(state, rootId);
  if (!layout.nodes.length) return null;
  const positions = new Map(layout.nodes.map((position) => [position.id, position]));
  const path = new Set(tab.stack);
  const currentId = tab.stack[tab.index];
  const currentIndex = tab.index;
  const branches = layout.nodes.flatMap((position) => {
    if (position.node.children.length < 2) return [];
    return position.node.children.flatMap((childId) => {
      if (path.has(childId)) return [];
      const branchNodes = descendants(state, childId)
        .map((id) => positions.get(id))
        .filter((node): node is PositionedNode => node !== undefined);
      if (!branchNodes.length) return [];
      const bounds = branchNodes.reduce(
        (current, node) => ({
          left: Math.min(current.left, node.x),
          top: Math.min(current.top, node.y - NODE_HEIGHT / 2),
          right: Math.max(current.right, node.x + NODE_WIDTH),
          bottom: Math.max(current.bottom, node.y + NODE_HEIGHT / 2),
        }),
        {
          left: Number.POSITIVE_INFINITY,
          top: Number.POSITIVE_INFINITY,
          right: Number.NEGATIVE_INFINITY,
          bottom: Number.NEGATIVE_INFINITY,
        },
      );
      const left = bounds.left - 18;
      const top = bounds.top - 18;
      const right = bounds.right + 18;
      const bottom = bounds.bottom + 18;
      return [
        { id: `${position.id}:${childId}`, left, top, width: right - left, height: bottom - top },
      ];
    });
  });

  const edges = layout.nodes.flatMap((parent) =>
    parent.node.children.flatMap((childId) => {
      const child = positions.get(childId);
      if (!child) return [];
      const childStackIndex = tab.stack.indexOf(childId);
      const onCurrentPath = childStackIndex >= 0;
      const isPastOrCurrent = onCurrentPath && childStackIndex <= currentIndex;
      const startX = parent.x + NODE_WIDTH;
      const endX = child.x;
      const curve = Math.max(42, (endX - startX) / 2);
      return [
        {
          id: `${parent.id}:${childId}`,
          d: `M ${startX} ${parent.y} C ${startX + curve} ${parent.y}, ${endX - curve} ${child.y}, ${endX} ${child.y}`,
          active: isPastOrCurrent,
          onCurrentPath,
        },
      ];
    }),
  );

  return (
    <div className="max-h-[60vh] max-w-full overflow-auto">
      <div
        className="relative"
        style={{ width: layout.width, height: layout.height, minWidth: layout.width }}
      >
        {branches.map((branch) => (
          <div
            key={branch.id}
            aria-hidden="true"
            className="pointer-events-none absolute z-0 rounded-[22px] border-2 border-dashed border-panel-foreground/30"
            style={{
              left: branch.left,
              top: branch.top,
              width: branch.width,
              height: branch.height,
            }}
          >
            <span
              title="Alternative branch"
              className="absolute -top-3 right-5 rounded-full bg-panel-foreground px-3 py-0.5 text-[11px] font-medium text-panel"
            >
              Branch
            </span>
          </div>
        ))}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
        >
          {edges.map((edge) => (
            <path
              key={edge.id}
              d={edge.d}
              fill="none"
              stroke={edge.active ? "var(--brand)" : "oklch(1 0 0 / 0.42)"}
              strokeWidth={edge.active ? 5 : 4}
              strokeDasharray={edge.onCurrentPath ? undefined : "10 9"}
              opacity={edge.active ? 1 : 0.6}
              strokeLinecap="round"
            />
          ))}
        </svg>
        {layout.nodes.map((position) => {
          const isCurrent = position.id === currentId;
          const stackIndex = tab.stack.indexOf(position.id);
          const isOnPath = stackIndex >= 0;
          const isForward = isOnPath && stackIndex > currentIndex;
          const status = isCurrent
            ? "You are here"
            : isForward
              ? "Forward"
              : isOnPath && position.id === rootId
                ? "Start"
                : undefined;

          return (
            <button
              key={position.id}
              type="button"
              disabled={!onNodeSelect}
              onClick={() => onNodeSelect?.(position.id)}
              title={position.node.url}
              aria-label={`${label(position.node.url)}${status ? `, ${status}` : !isOnPath ? ", alternative branch" : ""}`}
              className={`absolute z-20 flex h-[76px] w-[280px] flex-col justify-center rounded-[16px] border px-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default ${
                isCurrent
                  ? "border-brand bg-[#0b2038] shadow-[0_0_26px_oklch(0.615_0.211_256.1_/_0.25)]"
                  : isOnPath && !isForward
                    ? "border-panel-foreground/15 bg-tile"
                    : isForward
                      ? "border-brand/30 bg-tile/70"
                      : "border-panel-foreground/20 bg-tile/80"
              }`}
              style={{
                left: position.x,
                top: position.y - NODE_HEIGHT / 2,
              }}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Globe
                  className={`size-4 shrink-0 ${isCurrent ? "text-brand" : "text-brand/80"}`}
                />
                <span className="truncate text-sm font-semibold">{label(position.node.url)}</span>
              </span>
              {status && (
                <span
                  className={`mt-0.5 truncate pl-7 text-xs ${
                    isCurrent ? "text-brand" : "text-panel-foreground/55"
                  }`}
                >
                  {status}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
