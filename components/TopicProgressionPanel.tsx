"use client";

import type { TopicProgressionPlan } from "@/lib/progression/types";

const labels = { pitfall: "避坑方向", deep_dive: "深挖方向", variant: "变体方向" };
export function TopicProgressionPanel({ plan, facts, onFactChange, onAdd, onSwitch }: {
  plan: TopicProgressionPlan; facts: Record<number, string>; onFactChange: (step: number, value: string) => void;
  onAdd: (topic: string) => void; onSwitch: (topic: string) => void;
}) {
  const outline = [plan.basedOnHookText, plan.bridgeSentence, ...plan.beats.map((beat) => `${beat.step}. ${beat.goal}：${beat.outline} ${facts[beat.step] || beat.factPlaceholder || ""}`), plan.engagementCue].join("\n");
  return <section className="editorial-panel mb-4 space-y-4 p-4" aria-label="话题承接与下期衍生">
    <div><h2 className="text-sm font-black">承接与正文提纲</h2><p className="mt-2 text-sm">开头：{plan.basedOnHookText}</p><p className="mt-2 border-l-2 border-[var(--color-accent)] pl-3 text-sm">承接句：{plan.bridgeSentence}</p></div>
    {plan.beats.map((beat) => <div className="border-t border-[var(--color-line)] pt-3" key={beat.step}>
      <p className="text-sm font-bold tabular-nums">{String(beat.step).padStart(2, "0")} · {beat.goal}</p><p className="mt-1 text-sm">{beat.outline}</p>
      <input className="control-base mt-2 w-full p-2 text-sm" aria-label={`第 ${beat.step} 步真实素材`} placeholder={beat.factPlaceholder ?? "填入你的真实细节"} value={facts[beat.step] ?? ""} onChange={(event) => onFactChange(beat.step, event.target.value)} />
    </div>)}
    <p className="text-sm">互动提问：{plan.engagementCue}</p>
    <button className="button-secondary" onClick={() => void navigator.clipboard.writeText(outline)} type="button">复制完整开头+推进提纲</button>
    <h3 className="text-sm font-black">下一期衍生话题</h3>
    <div className="grid gap-3 md:grid-cols-3">{plan.followUpTopics.map((follow) => <article className="rounded-lg border border-[var(--color-line)] p-3" key={follow.type}>
      <p className="text-xs text-[var(--color-accent)]">{labels[follow.type]}</p><p className="mt-1 text-sm font-bold">{follow.title}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{follow.relation}</p>
      <div className="mt-2 flex flex-wrap gap-2"><button className="button-secondary" onClick={() => onAdd(follow.title)} type="button">+ 加入话题池</button><button className="button-secondary" onClick={() => onSwitch(follow.title)} type="button">推进这一篇 →</button></div>
    </article>)}</div>
  </section>;
}
