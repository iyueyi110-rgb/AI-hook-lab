"use client";

import React from "react";
import type { GenerateResponse, HistoryItem, HookResult, PlatformSatisfaction } from "@/lib/types";

const STORAGE_KEY = "ai-hook-lab-favorites";

export interface FavoriteSnapshot {
  hookId: string;
  rootTaskId?: string;
  text: string;
  editedText?: string;
  style: string;
  platform: GenerateResponse["platform"];
  contentType: GenerateResponse["contentType"];
  topic: string;
  savedAt: string;
  adopted?: boolean;
  overallScore?: number;
  platformSatisfaction?: PlatformSatisfaction;
}

function loadFavorites(): FavoriteSnapshot[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is FavoriteSnapshot =>
      Boolean(item && typeof item === "object" && typeof item.hookId === "string")) : [];
  } catch { return []; }
}

function saveFavorites(items: FavoriteSnapshot[]): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* memory fallback */ }
}

export function useFavorites(history: HistoryItem[] = []) {
  const [snapshots, setSnapshots] = React.useState<FavoriteSnapshot[]>(loadFavorites);
  const [legacyIds, setLegacyIds] = React.useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch { return []; }
  });

  React.useEffect(() => {
    if (!legacyIds.length || !history.length) return;
    const migrated = legacyIds.flatMap((id) => history.flatMap((item) => item.hooks
      .filter((hook) => hook.id === id).map((hook) => ({
        hookId: id, rootTaskId: item.rootTaskId, text: hook.text, style: hook.style,
        platform: item.platform, contentType: item.contentType, topic: item.topic,
        savedAt: item.generatedAt, adopted: hook.adopted, overallScore: hook.overallScore, platformSatisfaction: hook.platformSatisfaction,
      }))));
    const timer = window.setTimeout(() => {
      setSnapshots((previous) => {
        const combined = [...previous, ...migrated.filter((item) => !previous.some((saved) => saved.hookId === item.hookId))];
        saveFavorites(combined);
        return combined;
      });
      setLegacyIds((previous) => previous.filter((id) => !migrated.some((item) => item.hookId === id)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [history, legacyIds]);

  const toggleFavorite = React.useCallback((hookId: string, context?: {
    hook: HookResult; platform: GenerateResponse["platform"]; contentType: GenerateResponse["contentType"];
    topic: string; rootTaskId?: string;
  }) => {
    setSnapshots((prev) => {
      const next = prev.some((item) => item.hookId === hookId)
        ? prev.filter((item) => item.hookId !== hookId)
        : context ? [{ hookId, rootTaskId: context.rootTaskId, text: context.hook.text,
          style: context.hook.style, platform: context.platform, contentType: context.contentType,
          topic: context.topic, savedAt: new Date().toISOString(), adopted: context.hook.adopted,
          overallScore: context.hook.overallScore, platformSatisfaction: context.hook.platformSatisfaction }, ...prev] : prev;
      saveFavorites(next);
      return next;
    });
  }, []);

  return { favorites: [...snapshots.map((item) => item.hookId), ...legacyIds], snapshots, toggleFavorite };
}
