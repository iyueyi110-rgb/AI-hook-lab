"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle,
  Copy,
  Heart,
  Medal,
} from "@phosphor-icons/react";
import type { FrozenBrief } from "@/lib/workbench/taskState";
import type { HookResult, PlatformSatisfaction } from "@/lib/types";
import { RESULT_COPY } from "@/content/copy";

interface HookCardProps {
  hook: HookResult;
  frozenBrief?: FrozenBrief;
  onVariant?: (originalId: string, candidate: HookResult, action: "replace" | "adopt" | "favorite") => void;
  styleIndex: number;
  isFavorited: boolean;
  featured?: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleAdopted: (id: string) => void;
  onSetSatisfaction: (id: string, rating: PlatformSatisfaction) => void;
  onCopy?: (hook: HookResult) => void;
  coachActions?: boolean;
  onRewrite?: (id: string) => void;
  onSelect?: (id: string) => void;
  canRewrite?: boolean;
  canSelect?: boolean;
  selected?: boolean;
  recommendationRank?: number;
  comparisonExplanation?: string;
}

const scoreLabels: Array<{ key: keyof NonNullable<HookResult["scores"]>; label: string }> = [
  { key: "impact", label: "是否具体" },
  { key: "platformFit", label: "平台表达" },
  { key: "actionability", label: "容易理解" },
  { key: "shareability", label: "主题相关" },
];

export function HookCard({
  hook, frozenBrief, onVariant,
  styleIndex,
  isFavorited,
  featured = false,
  onToggleFavorite,
  onToggleAdopted,
  onSetSatisfaction,
  onCopy,
  coachActions = false,
  onRewrite,
  onSelect,
  canRewrite = false,
  canSelect = false,
  selected = false,
  recommendationRank,
  comparisonExplanation,
}: HookCardProps) {
  const [copied, setCopied] = useState(false);
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const [rewriteInstruction, setRewriteInstruction] = useState("");
  const [variants, setVariants] = useState<HookResult[]>([]);
  const [rewriteBusy, setRewriteBusy] = useState(false);
  const [rewriteError, setRewriteError] = useState("");
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overallScore = hook.overallScore ?? hook.score;

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(hook.text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = hook.text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1600);
    onCopy?.(hook);
  }, [hook, onCopy]);

  return (
    <article
      className={`border-b border-[var(--color-line)] p-4 transition-colors last:border-b-0 sm:p-5 ${
        selected
          ? "border-l-4 border-l-[var(--color-accent)] bg-[var(--color-accent-soft)]"
          : "bg-[var(--color-surface)]"
      } ${
        featured ? "border-t-2 border-t-[var(--color-accent)]" : selected ? "" : "hover:bg-[#fafaf8]"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {featured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-accent)] px-2.5 py-1 text-[11px] font-extrabold text-white">
                <Medal aria-hidden="true" size={14} weight="fill" />
                {RESULT_COPY.rankedFirst}
              </span>
            ) : (
              <span className="text-xs font-black tabular-nums text-[var(--color-muted)]">
                {String(styleIndex + 1).padStart(2, "0")}
              </span>
            )}
            <span className="text-xs font-extrabold text-[var(--color-accent)]">{hook.style}</span>
            {coachActions && recommendationRank && (
              <span className="rounded-full border border-[var(--color-accent)] px-2 py-1 text-[11px] font-extrabold text-[var(--color-accent)]">
                建议先看 {recommendationRank}
              </span>
            )}
            {hook.adopted && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-success-soft)] px-2 py-1 text-[11px] font-bold text-[var(--color-success)]">
                <CheckCircle aria-hidden="true" size={13} weight="fill" />
                {RESULT_COPY.chosenFinal}
              </span>
            )}
          </div>
          <p className={`mt-3 max-w-[68ch] font-semibold text-[var(--color-ink)] text-pretty ${featured ? "text-lg leading-8" : "text-[15px] leading-7"}`}>
            {hook.text}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-2xl font-black leading-none tabular-nums tracking-[-0.04em]">
            {overallScore ?? "—"}
          </div>
          <div className="mt-1 text-[10px] font-bold text-[var(--color-muted)]">{overallScore == null ? "暂无参考分" : "参考分 / 10"}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="button-secondary" onClick={handleCopy} type="button">
          {copied ? <Check aria-hidden="true" size={16} weight="bold" /> : <Copy aria-hidden="true" size={16} weight="bold" />}
          {copied ? "已复制" : RESULT_COPY.copy}
        </button>
        {coachActions ? (
          <>
            <button
              className="button-secondary"
              disabled={!canRewrite}
              onClick={() => onRewrite?.(hook.id)}
              type="button"
            >
              {RESULT_COPY.rewrite}
            </button>
            <button
              aria-pressed={selected}
              className={`button-secondary ${selected ? "border-[var(--color-success)] text-[var(--color-success)]" : ""}`}
              disabled={!canSelect}
              onClick={() => onSelect?.(hook.id)}
              type="button"
            >
              <CheckCircle aria-hidden="true" size={16} weight={selected ? "fill" : "bold"} />
              {selected ? RESULT_COPY.chosenFinal : RESULT_COPY.chooseFinal}
            </button>
          </>
        ) : (
          <>
            <button
              aria-pressed={isFavorited}
              className={`button-secondary ${isFavorited ? "border-[var(--color-accent)] text-[var(--color-accent)]" : ""}`}
              onClick={() => onToggleFavorite(hook.id)}
              type="button"
            >
              <Heart aria-hidden="true" size={16} weight={isFavorited ? "fill" : "bold"} />
              {isFavorited ? RESULT_COPY.saved : RESULT_COPY.save}
            </button>
            <button
              aria-pressed={Boolean(hook.adopted)}
              className={`button-secondary ${hook.adopted ? "border-[var(--color-success)] text-[var(--color-success)]" : ""}`}
              onClick={() => onToggleAdopted(hook.id)}
              type="button"
            >
              <CheckCircle aria-hidden="true" size={16} weight={hook.adopted ? "fill" : "bold"} />
              {hook.adopted ? "取消最终版本" : RESULT_COPY.chooseFinal}
            </button>
          </>
        )}
      </div>

      {!coachActions && frozenBrief && <div className="mt-3">
        <button className="button-secondary" type="button" aria-expanded={rewriteOpen} onClick={() => setRewriteOpen((open) => !open)}>改写这一条</button>
        {rewriteOpen && <div className="mt-3 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-subtle)] p-3">
          <label className="block text-xs font-bold">具体修改要求
            <input className="control-base mt-2 w-full bg-white px-3 py-2 text-sm" maxLength={300} value={rewriteInstruction} onChange={(event) => setRewriteInstruction(event.target.value)} placeholder="比如：更贴近新手第一次上手的场景" />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">{["精简到更短", "改成提问开场", "增加具体场景", "去掉夸张语气"].map((intention) => <button className="button-secondary" key={intention} onClick={() => setRewriteInstruction(intention)} type="button">{intention}</button>)}</div>
          <button className="button-primary mt-3" disabled={rewriteBusy} onClick={async () => {
            setRewriteBusy(true); setRewriteError("");
            try {
              const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...frozenBrief, count: 3, rewriteSource: hook.text, rewriteInstruction }) });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message ?? "改写未完成");
              setVariants((result.hooks as HookResult[]).map((variant) => ({ ...variant, parentCandidateId: hook.id })));
            } catch (error) { setRewriteError(error instanceof Error ? error.message : "改写未完成"); }
            finally { setRewriteBusy(false); }
          }} type="button">{rewriteBusy ? "改写中…" : "生成 3 个方向"}</button>
          {rewriteError && <p role="alert" className="mt-2 text-xs text-[var(--color-danger)]">{rewriteError}</p>}
          {variants.map((variant, index) => <article className="mt-3 border-t border-[var(--color-line)] pt-3" key={variant.id}>
            <p className="text-xs font-bold">{["A", "B", "C"][index]} · {variant.style}</p><p className="mt-1 text-sm">{variant.text}</p>
            <div className="mt-2 flex flex-wrap gap-2"><button className="button-secondary" onClick={() => void navigator.clipboard.writeText(variant.text)} type="button">复制</button>
              <button className="button-secondary" onClick={() => onVariant?.(hook.id, variant, "favorite")} type="button">收藏</button>
              <button className="button-secondary" onClick={() => onVariant?.(hook.id, variant, "adopt")} type="button">设为定稿</button>
              <button className="button-secondary" onClick={() => onVariant?.(hook.id, variant, "replace")} type="button">替换原卡片</button>
            </div>
          </article>)}
        </div>}
      </div>}

      {coachActions && comparisonExplanation && (
        <p className="mt-3 border-l-2 border-[var(--color-accent)] pl-3 text-xs leading-5 text-[var(--color-graphite)]">
          {comparisonExplanation}
        </p>
      )}

      {(hook.scores || hook.reasoning || hook.badcaseTags?.length) && (
        <details className="group mt-4 border-t border-[var(--color-line)] pt-3">
          <summary className="cursor-pointer list-none text-xs font-bold text-[var(--color-graphite)] hover:text-[var(--color-ink)]">
            查看参考分与理由
            <span aria-hidden="true" className="ml-1 inline-block transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              {hook.scores && (
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {scoreLabels.map(({ key, label }) => (
                    <div className="rounded-[8px] bg-[var(--color-surface-subtle)] px-3 py-2" key={key}>
                      <dt className="text-[11px] font-semibold text-[var(--color-muted)]">{label}</dt>
                      <dd className="mt-1 text-base font-black tabular-nums">{hook.scores?.[key]}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {hook.reasoning && (
                <p className="mt-3 max-w-[70ch] text-xs leading-5 text-[var(--color-graphite)]">
                  {hook.reasoning}
                </p>
              )}
              {Boolean(hook.badcaseTags?.length) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {hook.badcaseTags?.map((tag) => (
                    <span className="rounded-full bg-[var(--color-warning-soft)] px-2 py-1 text-[11px] font-bold text-[var(--color-warning)]" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {!coachActions && <fieldset>
              <legend className="text-[11px] font-bold text-[var(--color-muted)]">平台表达符合程度</legend>
              <div className="mt-2 flex gap-1">
                {([1, 2, 3, 4, 5] as PlatformSatisfaction[]).map((rating) => (
                  <button
                    aria-label={`平台表达符合程度 ${rating} 分`}
                    aria-pressed={hook.platformSatisfaction === rating}
                    className={`grid h-8 w-8 place-items-center rounded-[6px] border text-xs font-bold ${
                      hook.platformSatisfaction === rating
                        ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-white"
                        : "border-[var(--color-line)] bg-white text-[var(--color-graphite)] hover:border-[var(--color-ink)]"
                    }`}
                    key={rating}
                    onClick={() => onSetSatisfaction(hook.id, rating)}
                    type="button"
                  >
                    {rating}
                  </button>
                ))}
              </div>
            </fieldset>}
          </div>
        </details>
      )}
    </article>
  );
}
