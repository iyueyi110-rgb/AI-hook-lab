"use client";

import { useEffect, useRef, useState } from "react";
import { PLATFORM_CONFIG } from "@/lib/constants";
import type { TopicQueueItem } from "@/lib/progression/types";

const labels = { inbox: "待推进", framed: "已定切口", reviewing: "比较中", finalized: "已定稿" };
const statusColors = {
  inbox: "text-[var(--color-graphite)]", framed: "text-[var(--color-warning)]",
  reviewing: "text-[var(--color-ink)]", finalized: "text-[var(--color-success)]",
};
export function TopicQueueBar({ items, activeId, onAdd, onSelect, onRemove, warning, full }: {
  items: TopicQueueItem[]; activeId: string | null; onAdd: (topic: string) => void;
  onSelect: (item: TopicQueueItem) => void; onRemove: (item: TopicQueueItem) => void; warning: boolean; full: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const cancelRemove = () => { if (timer.current) clearTimeout(timer.current); setConfirmId(null); };
  const requestRemove = (id: string) => {
    if (timer.current) clearTimeout(timer.current);
    setConfirmId(id);
    timer.current = setTimeout(() => setConfirmId(null), 3000);
  };
  const submit = () => { if (!draft.trim() || full) return; onAdd(draft); setDraft(""); setExpanded(false); };
  return <nav aria-label="话题推进池" className="mx-auto max-w-7xl px-4 pt-3 md:px-6">
    <div className="editorial-panel flex min-w-0 flex-wrap items-center gap-2 p-2.5">
      <div className="md:hidden"><button className="button-secondary" onClick={() => setExpanded(!expanded)} type="button" aria-expanded={expanded}>
        + 新加 · 待推进 {items.filter((item) => item.status === "inbox").length} 个
      </button></div>
      <div className={`${expanded ? "flex" : "hidden"} w-full min-w-0 items-center gap-2 md:flex md:w-auto`}>
        <input aria-label="新加话题" className="control-base min-w-0 flex-1 px-3 py-2 text-sm md:w-48" maxLength={120} placeholder="+ 新加话题" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
        <button className="button-secondary shrink-0" disabled={!draft.trim() || full} onClick={submit} type="button">存入并切换</button>
      </div>
      <div className={`${expanded ? "flex" : "hidden"} min-w-0 flex-1 gap-2 overflow-x-auto md:flex`}>
        {items.map((item) => <div className="flex max-w-[21rem] shrink-0 items-center rounded-full border border-[var(--color-line)]" key={item.id}>
          {confirmId === item.id ? <>
            <span className="px-3 text-xs">确认移除？</span>
            <button className="rounded-full px-2 py-1.5 text-xs text-[var(--color-danger)]" onClick={() => { onRemove(item); cancelRemove(); }} type="button">确认移除</button>
            <button className="rounded-full px-2 py-1.5 text-xs" onClick={cancelRemove} type="button">取消</button>
          </> : <>
            <button aria-current={item.id === activeId ? "true" : undefined} className={`flex min-w-0 items-center gap-1 rounded-l-full px-3 py-1.5 text-xs ${item.id === activeId ? "bg-[var(--color-accent-soft)]" : ""}`} onClick={() => onSelect(item)} type="button" title={item.framedTopic ?? item.rawTopic}>
              <span className={`shrink-0 font-bold ${statusColors[item.status]}`}>{labels[item.status]} ·</span>
              <span className="max-w-[14rem] truncate">{item.framedTopic ?? item.rawTopic}</span>
              <span className="shrink-0">· {PLATFORM_CONFIG[item.platform]?.label ?? item.platform}</span>
            </button>
            <button aria-label={`移除话题：${item.rawTopic}`} className="rounded-r-full px-2 py-1.5 text-xs" onClick={() => requestRemove(item.id)} type="button">×</button>
          </>}
        </div>)}
      </div>
    </div>
    {full && <p role="alert" className="text-xs text-[var(--color-warning)]">话题池已满（30 条）；当前内容不会自动覆盖，可移除旧话题后再添加。</p>}
    {warning && <p role="alert" className="text-xs text-[var(--color-warning)]">本机存储不可用；刷新后话题池可能丢失。</p>}
  </nav>;
}
