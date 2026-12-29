"use client";

import { useState } from "react";
import type { TopicAngleOption } from "@/lib/progression/types";

const labels = { conflict_scene: "处境冲突", counter_intuitive: "反常识对比", concrete_constraint: "具体条件" };
export function TopicAnglePicker({ angles, onSelect, onClose }: {
  angles: TopicAngleOption[];
  onSelect: (angle: TopicAngleOption, fact: string, generate: boolean) => void;
  onClose: () => void;
}) {
  const [facts, setFacts] = useState<Record<string, string>>({});
  return <section className="mt-3 grid gap-2" aria-label="三个话题切口">
    <button className="button-secondary justify-self-end" onClick={onClose} type="button">收起切口</button>
    {angles.map((angle) => <article className="rounded-lg border border-[var(--color-line)] bg-white p-3" key={angle.angleType}>
      <p className="text-xs font-bold text-[var(--color-accent)]">{labels[angle.angleType]} · {angle.label}</p>
      <p className="mt-1 text-sm font-semibold">{angle.framedTopic}</p>
      <p className="mt-1 text-xs text-[var(--color-muted)]">适合：{angle.suggestedAudience}。{angle.rationale}</p>
      <label className="mt-2 block text-xs font-bold">真实细节（可选）
        <input aria-label={`${angle.label}的真实细节`} className="control-base mt-1 w-full px-2 py-2 text-sm" maxLength={120}
          placeholder={angle.factSlotPrompt} value={facts[angle.angleType] ?? ""}
          onChange={(event) => setFacts((current) => ({ ...current, [angle.angleType]: event.target.value }))} />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="button-secondary" onClick={() => onSelect(angle, facts[angle.angleType] ?? "", false)} type="button">回填继续编辑</button>
        <button className="button-secondary border-[var(--color-ink)]" onClick={() => onSelect(angle, facts[angle.angleType] ?? "", true)} type="button">采用此切口并生成</button>
      </div>
    </article>)}
  </section>;
}
