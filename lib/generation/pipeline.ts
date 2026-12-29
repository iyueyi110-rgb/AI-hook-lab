import { calculateClickScore, detectBadcases } from "../promptTemplates.ts";
import type { HookResult, HookScores } from "../types.ts";

function score(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(1, Math.min(10, Math.round(value)));
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase();
}

export function normalizeAndRankHooks(raw: HookResult[], wordLimit: number): HookResult[] {
  const seen = new Set<string>();
  const assessed = raw.map((hook, generatedPosition) => {
    const text = hook.text.trim();
    const key = normalizedText(text);
    const duplicate = seen.has(key);
    seen.add(key);
    const overallScore = score(hook.overallScore ?? hook.score);
    const scores: HookScores = {
      impact: score(hook.scores?.impact) ?? 6,
      platformFit: score(hook.scores?.platformFit) ?? 6,
      actionability: score(hook.scores?.actionability) ?? 6,
      shareability: score(hook.scores?.shareability) ?? 6,
    };
    const tags = new Set([
      ...(hook.badcaseTags ?? []),
      ...detectBadcases({ text, reasoning: hook.reasoning, scores, wordLimit }),
    ]);
    if (duplicate) tags.add("duplicate_text");
    return {
      ...hook,
      text,
      generatedPosition: hook.generatedPosition ?? generatedPosition + 1,
      overallScore,
      clickScore: overallScore === undefined ? undefined : calculateClickScore(overallScore),
      scores: hook.scores ? scores : undefined,
      badcaseTags: [...tags],
    };
  });
  return assessed.sort((a, b) => {
    const risky = (hook: HookResult) => (hook.badcaseTags ?? []).some((tag) =>
      ["too_long", "duplicate_text", "clickbait_risk", "promotional_tone"].includes(tag)) ? 1 : 0;
    return risky(a) - risky(b)
      || (b.overallScore ?? -1) - (a.overallScore ?? -1)
      || (b.scores?.impact ?? -1) - (a.scores?.impact ?? -1)
      || (b.scores?.platformFit ?? -1) - (a.scores?.platformFit ?? -1)
      || (b.scores?.actionability ?? -1) - (a.scores?.actionability ?? -1)
      || (b.scores?.shareability ?? -1) - (a.scores?.shareability ?? -1)
      || (a.generatedPosition ?? 0) - (b.generatedPosition ?? 0);
  });
}
