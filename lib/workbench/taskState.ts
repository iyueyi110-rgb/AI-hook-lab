import type { GenerateRequest, GenerateResponse, HookResult } from "../types.ts";

export type FrozenBrief = Pick<GenerateRequest, "topic" | "platform" | "contentType" | "targetAudience" | "emotionTone" | "wordLimit" | "imageDescription" | "factConstraints">;

export interface CreativeTask {
  rootTaskId: string;
  frozenBrief: FrozenBrief;
  adoptedHookId?: string;
  originalText?: string;
  editedFinalText?: string;
}

export function freezeBrief(brief: FrozenBrief): FrozenBrief {
  const factConstraints = brief.factConstraints?.map((fact) => fact.trim().slice(0, 120)).filter(Boolean).slice(0, 5);
  return {
    topic: brief.topic.trim(), platform: brief.platform, contentType: brief.contentType,
    targetAudience: brief.targetAudience?.trim() || undefined,
    emotionTone: brief.emotionTone || undefined,
    wordLimit: brief.wordLimit,
    imageDescription: brief.imageDescription?.trim() || undefined,
    factConstraints: factConstraints?.length ? factConstraints : undefined,
  };
}

export function isBriefDirty(draft: FrozenBrief, frozen: FrozenBrief): boolean {
  return JSON.stringify(freezeBrief(draft)) !== JSON.stringify(freezeBrief(frozen));
}

export function sameCreativeIntent(left: FrozenBrief, right: FrozenBrief): boolean {
  return left.topic === right.topic && left.platform === right.platform;
}

export function setFinalChoice(task: CreativeTask, hook?: HookResult): CreativeTask {
  return { ...task, adoptedHookId: hook?.id, originalText: hook?.text, editedFinalText: undefined };
}

export function withTaskSnapshot(response: GenerateResponse, task: CreativeTask): GenerateResponse {
  return { ...response, rootTaskId: task.rootTaskId, frozenBrief: task.frozenBrief };
}

export function replaceWithVariant(original: HookResult, variant: HookResult): HookResult {
  const originalHook = original.originalHook ?? { ...original, variants: undefined, originalHook: undefined };
  return { ...variant, adopted: original.adopted, variants: original.variants,
    originalHook: { ...originalHook, variants: undefined, originalHook: undefined } };
}

export function restoreReplacedHook(hook: HookResult): HookResult {
  if (!hook.originalHook) return hook;
  return { ...hook.originalHook, adopted: hook.adopted, variants: hook.variants, originalHook: undefined };
}

export function adoptVariantInBatch(hooks: HookResult[], variant: HookResult): HookResult[] {
  const withVariant = hooks.some((hook) => hook.id === variant.id) ? hooks : [...hooks, variant];
  return withVariant.map((hook) => ({ ...hook, adopted: hook.id === variant.id }));
}
