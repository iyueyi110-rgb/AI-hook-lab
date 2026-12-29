import type { GenerateRequest, GenerateResponse, HookResult } from "../types.ts";

export type FrozenBrief = Pick<GenerateRequest, "topic" | "platform" | "contentType" | "targetAudience" | "emotionTone" | "wordLimit" | "imageDescription">;

export interface CreativeTask {
  rootTaskId: string;
  frozenBrief: FrozenBrief;
  adoptedHookId?: string;
  originalText?: string;
  editedFinalText?: string;
}

export function freezeBrief(brief: FrozenBrief): FrozenBrief {
  return {
    topic: brief.topic.trim(), platform: brief.platform, contentType: brief.contentType,
    targetAudience: brief.targetAudience?.trim() || undefined,
    emotionTone: brief.emotionTone || undefined,
    wordLimit: brief.wordLimit,
    imageDescription: brief.imageDescription?.trim() || undefined,
  };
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
