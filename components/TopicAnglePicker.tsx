"use client";

import type { TopicAngleOption } from "@/lib/progression/types";

const labels = { conflict_scene: "处境冲突", counter_intuitive: "反常识对比", concrete_constraint: "具体条件" };
export function TopicAnglePicker({ angles, onSelect }: { angles: TopicAngleOption[]; onSelect: (angle: TopicAngleOption) => void }) {
  return <section className="mt-3 grid gap-2" aria-label="三个话题切口">
    {angles.map((angle) => <article className="rounded-lg border border-[var(--color-line)] bg-white p-3" key={angle.angleType}>
      <p className="text-xs font-bold text-[var(--color-accent)]">{labels[angle.angleType]} · {angle.label}</p>
      <p className="mt-1 text-sm font-semibold">{angle.framedTopic}</p>
      <p className="mt-1 text-xs text-[var(--color-muted)]">适合：{angle.suggestedAudience}。{angle.rationale}</p>
      <p className="mt-1 text-xs text-[var(--color-muted)]">真实细节：{angle.factSlotPrompt}</p>
      <button className="button-secondary mt-2" onClick={() => onSelect(angle)} type="button">回填切口</button>
    </article>)}
  </section>;
}
