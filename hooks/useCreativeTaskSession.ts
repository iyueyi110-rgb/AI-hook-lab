"use client";

import { useCallback, useRef, useState } from "react";
import type { HookResult } from "@/lib/types";
import { freezeBrief, sameCreativeIntent, setFinalChoice, type CreativeTask, type FrozenBrief } from "@/lib/workbench/taskState";

const STORAGE_KEY = "ai-hook-lab:creative-tasks:v1";

function loadTasks(): CreativeTask[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is CreativeTask =>
      Boolean(item && typeof item.rootTaskId === "string" && item.frozenBrief?.topic)) : [];
  } catch { return []; }
}

export function useCreativeTaskSession() {
  const [tasks, setTasks] = useState<CreativeTask[]>(loadTasks);
  const [activeRootTaskId, setActiveRootTaskId] = useState<string | null>(() => loadTasks()[0]?.rootTaskId ?? null);
  const activeRef = useRef<string | null>(activeRootTaskId);
  const pendingRef = useRef(false);

  const update = useCallback((next: CreativeTask[]) => {
    setTasks(next);
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 50))); } catch { /* memory fallback */ }
  }, []);

  const start = useCallback((draft: FrozenBrief, newIntent = false): CreativeTask => {
    const frozen = freezeBrief(draft);
    const previous = tasks.find((item) => item.rootTaskId === activeRef.current);
    const task = !newIntent && previous && sameCreativeIntent(previous.frozenBrief, frozen)
      ? previous
      : { rootTaskId: crypto.randomUUID(), frozenBrief: frozen };
    if (task !== previous) update([task, ...tasks]);
    activeRef.current = task.rootTaskId;
    setActiveRootTaskId(task.rootTaskId);
    return task;
  }, [tasks, update]);

  const switchTask = useCallback((rootTaskId: string | null) => {
    activeRef.current = rootTaskId;
    setActiveRootTaskId(rootTaskId);
  }, []);

  const adopt = useCallback((rootTaskId: string, hook?: HookResult) => {
    update(tasks.map((item) => item.rootTaskId === rootTaskId ? setFinalChoice(item, hook) : item));
  }, [tasks, update]);

  const editFinal = useCallback((rootTaskId: string, text: string | undefined) => {
    update(tasks.map((item) => item.rootTaskId === rootTaskId ? { ...item, editedFinalText: text } : item));
  }, [tasks, update]);

  return {
    tasks, activeRootTaskId, activeRef, pendingRef, start, switchTask, adopt, editFinal,
    activeTask: tasks.find((item) => item.rootTaskId === activeRootTaskId),
  };
}
