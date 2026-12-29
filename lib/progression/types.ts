import type { ContentType, EmotionTone, Platform } from "../types.ts";

export type AngleType = "conflict_scene" | "counter_intuitive" | "concrete_constraint";
export type FollowUpType = "pitfall" | "deep_dive" | "variant";

export interface TopicAngleOption {
  angleType: AngleType;
  label: string;
  framedTopic: string;
  suggestedAudience: string;
  rationale: string;
  factSlotPrompt: string;
}

export interface TopicProgressionPlan {
  basedOnHookId: string;
  basedOnHookText: string;
  bridgeSentence: string;
  beats: Array<{ step: number; goal: string; outline: string; factPlaceholder?: string }>;
  engagementCue: string;
  followUpTopics: Array<{ type: FollowUpType; title: string; relation: string }>;
}

export interface TopicQueueItem {
  id: string;
  rawTopic: string;
  framedTopic?: string;
  selectedAngleLabel?: string;
  factConstraints: string[];
  platform: Platform;
  contentType: ContentType;
  targetAudience?: string;
  emotionTone?: EmotionTone | "";
  wordLimit: number;
  status: "inbox" | "framed" | "reviewing" | "finalized";
  activeRootTaskId?: string;
  parentTopicId?: string;
  adoptedHookSnapshot?: { id: string; text: string };
  progressionPlan?: TopicProgressionPlan;
  createdAt: string;
  updatedAt: string;
}
