"use client";

import { useCallback, useState } from "react";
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
  const [storageWarning, setStorageWarning] = useState(false);
  const update = useCallback((next: TopicQueueItem[]) => {
    const limited = next.slice(0, 30);
    setItems(limited);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(limited)); setStorageWarning(false); }
    catch { setStorageWarning(true); }
  }, []);
  const add = useCallback((rawTopic: string, options: {
    platform: Platform; contentType: ContentType; targetAudience?: string;
    emotionTone?: EmotionTone | ""; wordLimit: number; parentTopicId?: string;
  }) => {
    if (!rawTopic.trim() || rawTopic.length > 120 || items.length >= 30) return undefined;
    const timestamp = new Date().toISOString();
    const item: TopicQueueItem = { id: crypto.randomUUID(), rawTopic: rawTopic.trim(),
      factConstraints: [], status: "inbox", ...options, createdAt: timestamp, updatedAt: timestamp };
    update([item, ...items]);
    return item;
  }, [items, update]);
  const patch = useCallback((id: string, changes: Partial<TopicQueueItem>) => {
    update(items.map((item) => item.id === id ? { ...item, ...changes, id: item.id, updatedAt: new Date().toISOString() } : item));
  }, [items, update]);
  const remove = useCallback((id: string) => update(items.filter((item) => item.id !== id)), [items, update]);
  const savePlan = useCallback((id: string, plan: TopicProgressionPlan) => patch(id, { progressionPlan: plan, status: "finalized" }), [patch]);
  return { items, storageWarning, add, patch, remove, savePlan };
}
