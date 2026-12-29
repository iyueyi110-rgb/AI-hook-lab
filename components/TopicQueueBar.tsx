"use client";

import { useState } from "react";
import type { TopicQueueItem } from "@/lib/progression/types";

const labels = { inbox: "待推进", framed: "已定切口", reviewing: "比较中", finalized: "已定稿" };
export function TopicQueueBar({ items, activeId, onAdd, onSelect, warning, full }: {
  items: TopicQueueItem[]; activeId: string | null; onAdd: (topic: string) => void;
  onSelect: (item: TopicQueueItem) => void; warning: boolean; full: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);
  const submit = () => { if (!draft.trim()) return; onAdd(draft); setDraft(""); setExpanded(false); };
  return <nav aria-label="话题推进池" className="mx-auto max-w-7xl px-4 pt-3 md:px-6">
    <div className="editorial-panel flex min-w-0 flex-wrap items-center gap-2 p-2.5">
      <button className="button-secondary md:hidden" onClick={() => setExpanded(!expanded)} type="button" aria-expanded={expanded}>
        + 新加 · 待推进 {items.filter((item) => item.status === "inbox").length} 个
      </button>
      <div className={`${expanded ? "flex" : "hidden"} w-full min-w-0 items-center gap-2 md:flex md:w-auto`}>
        <input aria-label="新加话题" className="control-base min-w-0 flex-1 px-3 py-2 text-sm md:w-48" maxLength={120} placeholder="+ 新加话题" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
        <button className="button-secondary shrink-0" disabled={!draft.trim() || full} onClick={submit} type="button">存入并切换</button>
      </div>
      <div className={`${expanded ? "flex" : "hidden"} min-w-0 flex-1 gap-2 overflow-x-auto md:flex`}>
        {items.map((item) => <button aria-current={item.id === activeId ? "true" : undefined} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${item.id === activeId ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]" : "border-[var(--color-line)]"}`} key={item.id} onClick={() => onSelect(item)} type="button">{labels[item.status]} · {item.framedTopic ?? item.rawTopic} · {item.platform}</button>)}
      </div>
    </div>
    {full && <p role="alert" className="text-xs text-[var(--color-warning)]">话题池已满（30 条）；当前内容不会自动覆盖，请整理后再添加。</p>}
    {warning && <p role="alert" className="text-xs text-[var(--color-warning)]">本机存储不可用；刷新后话题池可能丢失。</p>}
  </nav>;
}
