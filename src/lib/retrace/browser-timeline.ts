import { applyBrowserReplayAction, type State } from "./engine";
import type { BrowserActivity, BrowserTimelineResponse } from "./live-tabs";

const CHECKPOINT_INTERVAL = 32;

interface Checkpoint {
  cursor: number;
  state: State;
}

export interface BrowserReplayTimeline {
  baseId: number;
  baseToken: string;
  baseState: State;
  activities: BrowserActivity[];
  checkpoints: Checkpoint[];
  length: number;
  currentState: State;
}

function replayableActivities(timeline: BrowserTimelineResponse, activities: BrowserActivity[]) {
  return activities
    .filter((activity) => activity.id > timeline.baseId && activity.replayAction)
    .sort((a, b) => a.id - b.id);
}

function appendActivities(
  timeline: BrowserReplayTimeline,
  additions: BrowserActivity[],
): BrowserReplayTimeline {
  let state = timeline.currentState;
  let length = timeline.length;
  const activities = [...timeline.activities];
  const checkpoints = [...timeline.checkpoints];

  for (const activity of additions) {
    if (!activity.replayAction) continue;
    state = applyBrowserReplayAction(state, activity.replayAction, activity.at).state;
    activities.push(activity);
    length += 1;
    const cursor = length - 1;
    if (cursor - checkpoints[checkpoints.length - 1]!.cursor >= CHECKPOINT_INTERVAL) {
      checkpoints.push({ cursor, state });
    }
  }

  return { ...timeline, activities, checkpoints, length, currentState: state };
}

export function updateBrowserReplayTimeline(
  previous: BrowserReplayTimeline | null,
  source: BrowserTimelineResponse,
  activities: BrowserActivity[],
): BrowserReplayTimeline {
  const replayable = replayableActivities(source, activities);
  if (previous?.baseToken === source.baseToken && source.baseId >= previous.baseId) {
    const droppedCount = source.baseId - previous.baseId;
    const dropped = previous.activities.slice(0, droppedCount);
    const remaining = previous.activities.slice(droppedCount);
    const canShift =
      dropped.length === droppedCount &&
      (droppedCount === 0 || dropped[dropped.length - 1]?.id === source.baseId) &&
      remaining.every((activity, index) => activity.id === replayable[index]?.id);

    if (canShift) {
      if (droppedCount === 0 && replayable.length === previous.activities.length) return previous;

      let baseState = previous.baseState;
      if (source.baseState) {
        baseState = source.baseState;
      } else {
        for (const activity of dropped) {
          if (activity.replayAction)
            baseState = applyBrowserReplayAction(
              baseState,
              activity.replayAction,
              activity.at,
            ).state;
        }
      }

      const shifted: BrowserReplayTimeline = {
        baseId: source.baseId,
        baseToken: source.baseToken,
        baseState,
        activities: remaining,
        checkpoints: [
          { cursor: 0, state: baseState },
          ...previous.checkpoints
            .filter((checkpoint) => checkpoint.cursor > droppedCount)
            .map((checkpoint) => ({
              cursor: checkpoint.cursor - droppedCount,
              state: checkpoint.state,
            })),
        ],
        length: remaining.length + 1,
        currentState: previous.currentState,
      };
      return appendActivities(shifted, replayable.slice(remaining.length));
    }
  }

  if (!source.baseState)
    throw new Error("A browser timeline baseline is required to rebuild replay state.");
  const base: BrowserReplayTimeline = {
    baseId: source.baseId,
    baseToken: source.baseToken,
    baseState: source.baseState,
    activities: [],
    checkpoints: [{ cursor: 0, state: source.baseState }],
    length: 1,
    currentState: source.baseState,
  };
  return appendActivities(base, replayable);
}

export function browserReplayStateAt(timeline: BrowserReplayTimeline, cursor: number): State {
  const target = Math.max(0, Math.min(cursor, timeline.length - 1));
  let checkpoint = timeline.checkpoints[0]!;
  for (const candidate of timeline.checkpoints) {
    if (candidate.cursor > target) break;
    checkpoint = candidate;
  }

  let state = checkpoint.state;
  for (let index = checkpoint.cursor; index < target; index++) {
    const activity = timeline.activities[index];
    if (activity?.replayAction)
      state = applyBrowserReplayAction(state, activity.replayAction, activity.at).state;
  }
  return state;
}

export function findBrowserReplayCursor(
  timeline: BrowserReplayTimeline,
  tabId: string,
  nodeId: string,
): number {
  const isCurrentVisit = (state: State) => {
    const tab =
      state.tabs.find((item) => item.id === tabId) ??
      state.closed.find((item) => item.id === tabId);
    return tab?.stack[tab.index] === nodeId;
  };

  let state = timeline.baseState;
  let cursor = 0;
  for (let index = 0; index < timeline.activities.length; index++) {
    if (isCurrentVisit(state)) cursor = index;
    const activity = timeline.activities[index];
    if (activity?.replayAction)
      state = applyBrowserReplayAction(state, activity.replayAction, activity.at).state;
  }
  if (isCurrentVisit(state)) cursor = timeline.activities.length;
  return cursor;
}
