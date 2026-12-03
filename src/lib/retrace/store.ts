import { useCallback, useEffect, useState } from "react";
import { apply, createState, type Action, type State } from "./engine";

export interface LogEntry { i: number; at: number; action: Action | { type: "undo" | "redo" | "restore" }; ok: boolean; summary: string }
export interface Session { timeline: State[]; cursor: number; log: LogEntry[] }
export interface Saved { name: string; at: number; session: Session }

const KEY = "retrace:session";
const SAVED = "retrace:saved";
const fresh = (): Session => ({ timeline: [createState(0)], cursor: 0, log: [] });

export function isSession(x: unknown): x is Session {
  const s = x as Session;
  return !!s && Array.isArray(s.timeline) && s.timeline.length > 0 && typeof s.cursor === "number" && Array.isArray(s.log);
}

export function useRetrace() {
  const [session, setSession] = useState<Session>(fresh);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (isSession(s)) setSession(s);
      setSaved(JSON.parse(localStorage.getItem(SAVED) ?? "[]"));
    } catch { /* ignore corrupt storage */ }
    setHydrated(true);
  }, []);
  useEffect(() => { if (hydrated) localStorage.setItem(KEY, JSON.stringify(session)); }, [session, hydrated]);
  useEffect(() => { if (hydrated) localStorage.setItem(SAVED, JSON.stringify(saved)); }, [saved, hydrated]);

  const state = session.timeline[session.cursor] ?? session.timeline[0]!;

  const dispatch = useCallback((a: Action) => {
    setSession((s) => {
      const cur = s.timeline[s.cursor]!;
      const r = apply(cur, a);
      setLastError(r.ok ? null : r.summary);
      const entry: LogEntry = { i: s.log.length + 1, at: Date.now(), action: a, ok: r.ok, summary: r.summary };
      if (!r.ok) return { ...s, log: [...s.log, entry] };
      const timeline = [...s.timeline.slice(0, s.cursor + 1), r.state].slice(-300);
      return { timeline, cursor: timeline.length - 1, log: [...s.log, entry] };
    });
  }, []);

  const travel = useCallback((kind: "undo" | "redo" | number) => {
    setSession((s) => {
      const to = kind === "undo" ? s.cursor - 1 : kind === "redo" ? s.cursor + 1 : kind;
      if (to < 0 || to >= s.timeline.length) { setLastError(kind === "undo" ? "Nothing to undo" : "Nothing to redo"); return s; }
      setLastError(null);
      if (typeof kind === "number") return { ...s, cursor: to };
      return { ...s, cursor: to, log: [...s.log, { i: s.log.length + 1, at: Date.now(), action: { type: kind }, ok: true, summary: kind === "undo" ? "Undo" : "Redo" }] };
    });
  }, []);

  return {
    state, session, saved, lastError, hydrated, dispatch, travel,
    reset: () => setSession(fresh()),
    load: (s: Session) => setSession(s),
    save: (name: string) => setSaved((v) => [{ name, at: Date.now(), session }, ...v.filter((x) => x.name !== name)]),
    removeSaved: (name: string) => setSaved((v) => v.filter((x) => x.name !== name)),
  };
}

export function download(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
