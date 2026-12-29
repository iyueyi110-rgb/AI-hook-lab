"use client";

import { useCallback, useRef, useState } from "react";
import type { TopicQueueItem, TopicProgressionPlan } from "@/lib/progression/types";
import type { ContentType, EmotionTone, Platform } from "@/lib/types";

const STORAGE_KEY = "ai-hook-lab:topic-queue:v1";

function load(): TopicQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is TopicQueueItem =>
      Boolean(item && typeof item.id === "string" && typeof item.rawTopic === "string")) : [];
  } catch { return []; }
}
export function useTopicQueue() {
  const [items, setItems] = useState<TopicQueueItem[]>(load);
  const itemsRef = useRef(items);
  const [storageWarning, setStorageWarning] = useState(false);
  const update = useCallback((change: (current: TopicQueueItem[]) => TopicQueueItem[]) => {
    const limited = change(itemsRef.current).slice(0, 30);
    itemsRef.current = limited;
    setItems(limited);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(limited)); setStorageWarning(false); }
    catch { setStorageWarning(true); }
  }, []);
  const add = useCallback((rawTopic: string, options: {
    platform: Platform; contentType: ContentType; targetAudience?: string;
    emotionTone?: EmotionTone | ""; wordLimit: number; parentTopicId?: string;
  }) => {
    if (!rawTopic.trim() || rawTopic.length > 120 || itemsRef.current.length >= 30) return undefined;
    const timestamp = new Date().toISOString();
    const item: TopicQueueItem = { id: crypto.randomUUID(), rawTopic: rawTopic.trim(),
      factConstraints: [], status: "inbox", ...options, createdAt: timestamp, updatedAt: timestamp };
    update((current) => [item, ...current]);
    return item;
  }, [update]);
  const patch = useCallback((id: string, changes: Partial<TopicQueueItem>) => {
    update((current) => current.map((item) => item.id === id ? { ...item, ...changes, id: item.id, updatedAt: new Date().toISOString() } : item));
  }, [update]);
  const remove = useCallback((id: string) => update((current) => current.filter((item) => item.id !== id)), [update]);
  const savePlan = useCallback((id: string, plan: TopicProgressionPlan) => patch(id, { progressionPlan: plan, status: "finalized" }), [patch]);
  return { items, storageWarning, add, patch, remove, savePlan };
}
