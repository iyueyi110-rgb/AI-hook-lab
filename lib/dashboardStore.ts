import { getSharedPostgresPool } from "./persistence/postgresPool.ts";
import { writeJsonAtomically } from "./persistence/jsonFileStore.ts";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { CONTENT_TYPE_CONFIG, PLATFORM_CONFIG } from "./constants";
import { normalizeDataOrigin } from "./evaluation/origins";
import type { DataOrigin } from "./evaluation/types";
import { findSensitiveInputHints } from "./promptTemplates";
import {
  assertProductionDatabaseConfigured,
  getConfiguredDatabaseUrl,
} from "./persistence.ts";

export type DashboardDataOrigin = DataOrigin;

export interface DashboardFeedbackFilters {
  platform?: string;
  promptVersion?: string;
  trigger?: string;
  strategyCardId?: string;
  strategyCardVersion?: number;
  /** Inclusive RFC 3339 lower bound. */
  from?: string;
  /** Exclusive RFC 3339 upper bound. */
  to?: string;
}

export type DashboardEventType =
  | "generation_start"
  | "generation_complete"
  | "generation_error"
  | "hook_copied"
  | "hook_favorited"
  | "hook_unfavorited"
  | "hook_adopted"
  | "hook_unadopted"
  | "platform_satisfaction"
  | "creator_feedback"
  | "agent_run_start"
  | "agent_clarification"
  | "agent_brief_confirmed"
  | "agent_tool_call"
  | "agent_revision"
  | "agent_final_confirmed"
  | "agent_memory_applied"
  | "agent_memory_deleted"
  | "agent_strategy_event"
  | "topic_queued" | "topic_angle_generated" | "topic_angle_adopted" | "topic_plan_generated" | "topic_spinoff_created";

export interface DashboardEvent {
  id: string;
  type: DashboardEventType;
  timestamp: string;
  dataOrigin: DashboardDataOrigin;
  payload?: Record<string, unknown>;
}

export interface DashboardSummary {
  totals: {
    events: number;
    generationsStarted: number;
    generationsCompleted: number;
    generationsFailed: number;
    hooksGenerated: number;
    hooksCopied: number;
    hooksFavorited: number;
    hooksAdopted: number;
    satisfactionCount: number;
  };
  rates: {
    completionRate: number;
    favoriteRate: number;
    adoptionRate: number;
    copyRate: number;
  };
  averages: {
    avgScore: number;
    avgDurationMs: number;
    avgPlatformSatisfaction: number;
  };
  platformDistribution: Record<string, number>;
  promptVersionDistribution: Record<string, number>;
  dataOriginDistribution: Record<DashboardDataOrigin, number>;
  badcaseDistribution: Record<string, number>;
  platformMetrics: Record<
    string,
    {
      generations: number;
      hooksGenerated: number;
      avgClickScore: number;
      badcaseCount: number;
    }
  >;
  feedback: {
    totals: {
      promptsShown: number;
      submitted: number;
      skipped: number;
      linkedCompletedTasks: number;
      totalCompletedTasks: number;
      tasksWithConfirmedUsage: number;
    };
    responseRate: number;
    taskCoverageRate: number;
    taskAdoptionRate: number;
    usageOutcomeDistribution: Record<string, number>;
    reasonDistribution: Record<string, number>;
    triggerDistribution: Record<string, number>;
    platformDistribution: Record<string, number>;
    promptVersionDistribution: Record<string, number>;
    modelHumanAlignment: Record<
      string,
      { agreed: number; missedByModel: number; modelOnly: number }
    >;
  };
  strategies: {
    totals: {
      uniqueShown: number;
      selected: number;
      ignored: number;
      feedback: number;
      selectedTasks: number;
      completedTasks: number;
      adoptedTasks: number;
      badcaseCount: number;
      platformMismatchCount: number;
    };
    selectionRate: number;
    generationCompletionRate: number;
    taskAdoptionRate: number;
    avgSatisfaction: number;
    fitDistribution: Record<string, number>;
    notApplicableReasonDistribution: Record<string, number>;
    observationalWarning: string;
  };
  topicFunnel?: Record<"queued" | "angles" | "adopted" | "plans" | "spinoffs", number>;
  recentEvents: DashboardEvent[];
}

const DATA_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "data");
const EVENTS_FILE = path.join(DATA_DIR, "dashboard-events.json");
const MAX_EVENTS = 5000;
const databaseUrl = getConfiguredDatabaseUrl();
const pool = databaseUrl ? getSharedPostgresPool(databaseUrl) : null;
const EVENT_TYPES = new Set<DashboardEventType>([
  "generation_start",
  "generation_complete",
  "generation_error",
  "hook_copied",
  "hook_favorited",
  "hook_unfavorited",
  "hook_adopted",
  "hook_unadopted",
  "platform_satisfaction",
  "creator_feedback",
  "agent_run_start",
  "agent_clarification",
  "agent_brief_confirmed",
  "agent_tool_call",
  "agent_revision",
  "agent_final_confirmed",
  "agent_memory_applied",
  "agent_memory_deleted",
  "agent_strategy_event",
  "topic_queued", "topic_angle_generated", "topic_angle_adopted", "topic_plan_generated", "topic_spinoff_created",
]);
const PLATFORMS = new Set(Object.keys(PLATFORM_CONFIG));
const CONTENT_TYPES = new Set(Object.keys(CONTENT_TYPE_CONFIG));
const PROMPT_VARIANTS = new Set(["baseline", "candidate"]);
const BADCASE_TAGS = new Set([
  "too_long",
  "too_short",
  "clickbait_risk",
  "too_generic",
  "weak_reasoning",
  "platform_mismatch",
]);
const GENERATION_ERROR_CATEGORIES = new Set([
  "API Key 未配置",
  "请求格式错误",
  "主题为空",
  "主题过长",
  "目标用户描述过长",
  "输入包含疑似个人信息",
  "平台不支持",
  "内容类型不支持",
  "API Key 无效",
  "请求太频繁",
  "AI 服务异常",
  "AI 返回为空",
  "JSON 解析失败",
  "请求超时",
  "生成失败",
  "网络错误",
]);
const MAX_ANALYTICS_STRING_LENGTH = 100;
const MAX_HOOK_ID_LENGTH = 128;
const MAX_TOPIC_ID = 1_000_000;
const MAX_HOOK_COUNT = 100;
const MAX_GENERATION_DURATION_MS = 600_000;
const MAX_BADCASE_TAGS = 60;
const MAX_FEEDBACK_REASON_TAGS = 3;
const FEEDBACK_STATUSES = new Set(["shown", "submitted", "skipped"]);
const FEEDBACK_TRIGGERS = new Set([
  "adoption",
  "explicit_batch_reject",
  "sampled_before_regenerate",
  "low_satisfaction",
]);
const FEEDBACK_SCOPES = new Set(["hook", "batch"]);
const FEEDBACK_USAGE_OUTCOMES = new Set([
  "direct_use",
  "light_edit",
  "heavy_rewrite",
  "reference_only",
]);
const FEEDBACK_REASON_TAGS = new Set([
  "not_relevant",
  "too_generic",
  "platform_mismatch",
  "tone_mismatch",
  "length_mismatch",
  "weak_reasoning",
  "clickbait_risk",
  "repetitive",
  "hard_to_execute",
  "other",
]);
const COMPARABLE_FEEDBACK_TAGS = [
  "weak_reasoning",
  "clickbait_risk",
  "too_generic",
  "platform_mismatch",
] as const;
const AGENT_STATUSES = new Set([
  "understanding",
  "analyzing_image",
  "awaiting_brief_confirmation",
  "generating",
  "reviewing",
  "revising",
  "awaiting_final_confirmation",
  "completed",
  "failed",
  "cancelled",
]);
const AGENT_TOOLS = new Set([
  "analyze_image",
  "generate_hooks",
  "rewrite_hook",
  "regenerate_batch",
  "compare_candidates",
  "save_final_choice",
]);
const AGENT_COMMANDS = new Set([
  "message",
  "confirm_brief",
  "select_candidate",
  "rewrite_candidate",
  "reject_batch",
  "confirm_final",
  "retry",
]);
const AGENT_TOOL_STATUSES = new Set(["requested", "running", "completed", "error", "denied"]);
const AGENT_CLARIFICATION_FIELDS = new Set(["topic", "platform", "contentType"]);
const AGENT_MEMORY_DELETE_SCOPES = new Set(["single", "all"]);
const STRATEGY_EVENT_ACTIONS = new Set(["shown", "selected", "ignored", "feedback"]);
const STRATEGY_FITS = new Set(["helpful", "unhelpful", "not_applicable"]);
const STRATEGY_NOT_APPLICABLE_REASONS = new Set([
  "platform",
  "content_type",
  "audience",
  "tone",
  "topic",
  "other",
]);

interface PayloadFieldRule {
  persist?: boolean;
  validate(value: unknown, field: string): unknown;
}

interface EventPayloadSchema {
  fields: Record<string, PayloadFieldRule>;
  required: readonly string[];
}

function invalidPayload(field: string): never {
  throw new Error(`Invalid dashboard event payload field: ${field}`);
}

function enumRule(values: ReadonlySet<string>): PayloadFieldRule {
  return {
    validate(value, field) {
      if (typeof value !== "string" || !values.has(value)) invalidPayload(field);
      return value;
    },
  };
}

function stringRule(maxLength: number, persist = true): PayloadFieldRule {
  return {
    persist,
    validate(value, field) {
      if (typeof value !== "string" || value.length === 0 || value.length > maxLength) {
        invalidPayload(field);
      }
      return value;
    },
  };
}

function numberRule(min: number, max: number, integer = false): PayloadFieldRule {
  return {
    validate(value, field) {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < min ||
        value > max ||
        (integer && !Number.isInteger(value))
      ) {
        invalidPayload(field);
      }
      return value;
    },
  };
}

const platformRule = enumRule(PLATFORMS);
const contentTypeRule = enumRule(CONTENT_TYPES);
const promptVariantRule = enumRule(PROMPT_VARIANTS);
const analyticsStringRule = stringRule(MAX_ANALYTICS_STRING_LENGTH);
const hookIdRule = stringRule(MAX_HOOK_ID_LENGTH);
const browserContextRule = stringRule(MAX_HOOK_ID_LENGTH);
const clickScoreRule = numberRule(0, 100);
const browserContextFields: Record<string, PayloadFieldRule> = {
  anonymousCreatorId: browserContextRule,
  taskId: browserContextRule,
};
const interactionContextFields: Record<string, PayloadFieldRule> = {
  platform: platformRule,
  contentType: contentTypeRule,
  templateVersion: analyticsStringRule,
  promptVariant: promptVariantRule,
  clickScore: clickScoreRule,
};
const interactionFields: Record<string, PayloadFieldRule> = {
  hookId: hookIdRule,
  ...browserContextFields,
  ...interactionContextFields,
};
const badcaseTagsRule: PayloadFieldRule = {
  validate(value, field) {
    if (
      !Array.isArray(value) ||
      value.length > MAX_BADCASE_TAGS ||
      value.some((tag) => typeof tag !== "string" || !BADCASE_TAGS.has(tag))
    ) {
      invalidPayload(field);
    }
    return [...value];
  },
};
const feedbackReasonTagsRule: PayloadFieldRule = {
  validate(value, field) {
    if (
      !Array.isArray(value) ||
      value.length > MAX_FEEDBACK_REASON_TAGS ||
      value.some((tag) => typeof tag !== "string" || !FEEDBACK_REASON_TAGS.has(tag))
    ) {
      invalidPayload(field);
    }
    return [...value];
  },
};
const feedbackCommentRule: PayloadFieldRule = {
  validate(value, field) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (
      typeof value !== "string" ||
      trimmed.length === 0 ||
      trimmed.length > MAX_ANALYTICS_STRING_LENGTH ||
      findSensitiveInputHints(trimmed).length > 0
    ) {
      invalidPayload(field);
    }
    return trimmed;
  },
};
const generationErrorRule = enumRule(GENERATION_ERROR_CATEGORIES);
const compatibilityTopicIdRule: PayloadFieldRule = {
  persist: false,
  validate(value, field) {
    if (typeof value === "string" && value.length > 0 && value.length <= MAX_HOOK_ID_LENGTH) {
      return value;
    }
    if (
      typeof value === "number" &&
      Number.isFinite(value) &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= MAX_TOPIC_ID
    ) {
      return value;
    }
    invalidPayload(field);
  },
};

const EVENT_PAYLOAD_SCHEMAS: Record<DashboardEventType, EventPayloadSchema> = {
  topic_queued: { fields: { taskId: browserContextRule, platform: platformRule }, required: [] },
  topic_angle_generated: { fields: { taskId: browserContextRule, platform: platformRule }, required: [] },
  topic_angle_adopted: { fields: { taskId: browserContextRule, platform: platformRule }, required: [] },
  topic_plan_generated: { fields: { taskId: browserContextRule, platform: platformRule }, required: [] },
  topic_spinoff_created: { fields: { taskId: browserContextRule, platform: platformRule }, required: [] },
  generation_start: {
    fields: {
      ...browserContextFields,
      platform: platformRule,
      contentType: contentTypeRule,
      promptVariant: promptVariantRule,
      topicId: compatibilityTopicIdRule,
    },
    required: ["platform"],
  },
  generation_complete: {
    fields: {
      ...browserContextFields,
      platform: platformRule,
      contentType: contentTypeRule,
      model: analyticsStringRule,
      templateVersion: analyticsStringRule,
      promptVariant: promptVariantRule,
      hookCount: numberRule(0, MAX_HOOK_COUNT, true),
      avgScore: numberRule(0, 10),
      avgClickScore: clickScoreRule,
      durationMs: numberRule(0, MAX_GENERATION_DURATION_MS),
      badcaseTags: badcaseTagsRule,
    },
    required: ["platform", "hookCount"],
  },
  generation_error: {
    fields: { ...browserContextFields, error: generationErrorRule },
    required: ["error"],
  },
  hook_copied: {
    fields: { ...interactionFields, style: analyticsStringRule },
    required: ["hookId"],
  },
  hook_favorited: { fields: interactionFields, required: ["hookId"] },
  hook_unfavorited: { fields: interactionFields, required: ["hookId"] },
  hook_adopted: { fields: interactionFields, required: ["hookId"] },
  hook_unadopted: { fields: interactionFields, required: ["hookId"] },
  platform_satisfaction: {
    fields: {
      ...interactionFields,
      rating: numberRule(1, 5, true),
    },
    required: ["hookId", "rating"],
  },
  creator_feedback: {
    fields: {
      promptId: browserContextRule,
      status: enumRule(FEEDBACK_STATUSES),
      trigger: enumRule(FEEDBACK_TRIGGERS),
      scope: enumRule(FEEDBACK_SCOPES),
      anonymousCreatorId: browserContextRule,
      taskId: browserContextRule,
      hookId: hookIdRule,
      usageOutcome: enumRule(FEEDBACK_USAGE_OUTCOMES),
      reasonTags: feedbackReasonTagsRule,
      comment: feedbackCommentRule,
      ...interactionContextFields,
      modelBadcaseTags: badcaseTagsRule,
    },
    required: ["promptId", "status", "trigger", "scope", "anonymousCreatorId", "taskId"],
  },
  agent_run_start: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      platform: platformRule,
      contentType: contentTypeRule,
      memoryCount: numberRule(0, 100, true),
    },
    required: ["status"],
  },
  agent_clarification: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      field: enumRule(AGENT_CLARIFICATION_FIELDS),
      attempt: numberRule(1, 2, true),
    },
    required: ["status", "field", "attempt"],
  },
  agent_brief_confirmed: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      platform: platformRule,
      contentType: contentTypeRule,
      memoryCount: numberRule(0, 100, true),
    },
    required: ["status"],
  },
  agent_tool_call: {
    fields: {
      status: enumRule(AGENT_TOOL_STATUSES),
      tool: enumRule(AGENT_TOOLS),
      candidateCount: numberRule(0, MAX_HOOK_COUNT, true),
      durationMs: numberRule(0, MAX_GENERATION_DURATION_MS),
    },
    required: ["status", "tool"],
  },
  agent_revision: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      command: enumRule(AGENT_COMMANDS),
      round: numberRule(1, 3, true),
      candidateCount: numberRule(0, MAX_HOOK_COUNT, true),
    },
    required: ["status", "command", "round"],
  },
  agent_final_confirmed: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      candidateCount: numberRule(1, MAX_HOOK_COUNT, true),
      durationMs: numberRule(0, MAX_GENERATION_DURATION_MS),
    },
    required: ["status", "candidateCount"],
  },
  agent_memory_applied: {
    fields: {
      status: enumRule(AGENT_STATUSES),
      memoryCount: numberRule(1, 100, true),
    },
    required: ["status", "memoryCount"],
  },
  agent_memory_deleted: {
    fields: {
      scope: enumRule(AGENT_MEMORY_DELETE_SCOPES),
      memoryCount: numberRule(0, 100, true),
    },
    required: ["scope", "memoryCount"],
  },
  agent_strategy_event: {
    fields: {
      action: enumRule(STRATEGY_EVENT_ACTIONS),
      presentationId: browserContextRule,
      strategyCardId: browserContextRule,
      strategyCardVersion: numberRule(1, 1_000_000, true),
      taskId: browserContextRule,
      platform: platformRule,
      contentType: contentTypeRule,
      strategyFit: enumRule(STRATEGY_FITS),
      notApplicableReason: enumRule(STRATEGY_NOT_APPLICABLE_REASONS),
    },
    required: [
      "action",
      "presentationId",
      "strategyCardId",
      "strategyCardVersion",
      "platform",
      "contentType",
    ],
  },
};

function validateCreatorFeedbackConditions(payload: Record<string, unknown>): void {
  const status = payload.status;
  const trigger = payload.trigger;
  const scope = payload.scope;
  const reasonTags = payload.reasonTags;
  const hasReasons = Array.isArray(reasonTags) && reasonTags.length > 0;
  const hasResponse =
    payload.usageOutcome !== undefined || payload.reasonTags !== undefined || payload.comment !== undefined;

  if (scope === "hook" && typeof payload.hookId !== "string") invalidPayload("hookId");
  if (scope === "batch" && payload.hookId !== undefined) invalidPayload("hookId");
  if ((trigger === "adoption" || trigger === "low_satisfaction") && scope !== "hook") {
    invalidPayload("scope");
  }
  if (
    (trigger === "explicit_batch_reject" || trigger === "sampled_before_regenerate") &&
    scope !== "batch"
  ) {
    invalidPayload("scope");
  }

  if (status !== "submitted") {
    if (hasResponse) invalidPayload("status");
    return;
  }

  if (trigger === "adoption") {
    if (payload.usageOutcome === undefined) invalidPayload("usageOutcome");
    if (payload.usageOutcome === "direct_use") {
      if (payload.reasonTags !== undefined || payload.comment !== undefined) {
        invalidPayload("reasonTags");
      }
      return;
    }
    if (!hasReasons) invalidPayload("reasonTags");
    return;
  }

  if (payload.usageOutcome !== undefined) invalidPayload("usageOutcome");
  if (!hasReasons) invalidPayload("reasonTags");
}

function validateStrategyEventConditions(payload: Record<string, unknown>): void {
  if (payload.action !== "feedback") {
    if (payload.strategyFit !== undefined || payload.notApplicableReason !== undefined) {
      invalidPayload("strategyFit");
    }
    return;
  }
  if (payload.strategyFit === undefined) invalidPayload("strategyFit");
  if (payload.strategyFit === "not_applicable") {
    if (payload.notApplicableReason === undefined) invalidPayload("notApplicableReason");
  } else if (payload.notApplicableReason !== undefined) {
    invalidPayload("notApplicableReason");
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function rate(numerator: number, denominator: number): number {
  return denominator > 0 ? Math.round((numerator / denominator) * 100) : 0;
}

async function ensureStore(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
}

function isDashboardEventType(value: unknown): value is DashboardEventType {
  return typeof value === "string" && EVENT_TYPES.has(value as DashboardEventType);
}

export function validateDashboardPayload(
  eventType: DashboardEventType,
  raw: unknown,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) invalidPayload("payload");

  const schema = EVENT_PAYLOAD_SCHEMAS[eventType];
  const input = raw as Record<string, unknown>;
  const payload: Record<string, unknown> = {};

  for (const [field, value] of Object.entries(input)) {
    const rule = schema.fields[field];
    if (!rule) invalidPayload(field);
    if (value === undefined) continue;
    const validated = rule.validate(value, field);
    if (rule.persist !== false) payload[field] = validated;
  }

  for (const field of schema.required) {
    if (!Object.hasOwn(input, field) || input[field] === undefined) invalidPayload(field);
  }

  if (eventType === "creator_feedback") validateCreatorFeedbackConditions(payload);
  if (eventType === "agent_strategy_event") validateStrategyEventConditions(payload);

  return payload;
}

function parseEvent(raw: unknown): DashboardEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (!isDashboardEventType(item.type)) return null;

  try {
    const payload = validateDashboardPayload(item.type, item.payload);
    return {
      id: String(item.id ?? createId()),
      type: item.type,
      timestamp: String(item.timestamp ?? new Date().toISOString()),
      dataOrigin: normalizeDataOrigin(item.dataOrigin),
      payload,
    };
  } catch {
    return null;
  }
}

export async function readDashboardEvents(): Promise<DashboardEvent[]> {
  assertProductionDatabaseConfigured();
  if (pool) {
    const result = await pool.query<DashboardEvent>(
      `SELECT id, type, timestamp::text, data_origin AS "dataOrigin", payload
       FROM dashboard_event ORDER BY timestamp DESC LIMIT $1`,
      [MAX_EVENTS]
    );
    return result.rows
      .reverse()
      .map(parseEvent)
      .filter((event: DashboardEvent | null): event is DashboardEvent => Boolean(event));
  }
  await ensureStore();
  try {
    const raw = await readFile(EVENTS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(parseEvent).filter((event): event is DashboardEvent => Boolean(event));
  } catch {
    return [];
  }
}

export async function appendDashboardEvent(input: {
  type: unknown;
  timestamp?: unknown;
  payload?: unknown;
  dataOrigin?: unknown;
}): Promise<DashboardEvent> {
  if (!isDashboardEventType(input.type)) {
    throw new Error("Unsupported dashboard event type");
  }
  const dataOrigin = normalizeDataOrigin(input.dataOrigin);
  const payload = validateDashboardPayload(input.type, input.payload);
  assertProductionDatabaseConfigured();

  const event: DashboardEvent = {
    id: createId(),
    type: input.type,
    timestamp:
      typeof input.timestamp === "string" && input.timestamp
        ? input.timestamp
        : new Date().toISOString(),
    dataOrigin,
    payload,
  };

  if (pool) {
    await pool.query(
      `INSERT INTO dashboard_event (id, type, timestamp, data_origin, payload)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [event.id, event.type, event.timestamp, event.dataOrigin, JSON.stringify(event.payload ?? {})]
    );
    return event;
  }

  const events = await readDashboardEvents();
  const next = [...events, event].slice(-MAX_EVENTS);
  await writeJsonAtomically(EVENTS_FILE, next);
  return event;
}

export function summarizeDashboardEvents(
  allEvents: DashboardEvent[],
  origin: DashboardDataOrigin = "real_user",
  feedbackFilters: DashboardFeedbackFilters = {},
): DashboardSummary {
  const fromMs = feedbackFilters.from ? Date.parse(feedbackFilters.from) : undefined;
  const toMs = feedbackFilters.to ? Date.parse(feedbackFilters.to) : undefined;
  const selectedStrategyTaskIdsForFilter = new Set(
    allEvents
      .filter((event) => {
        if (event.dataOrigin !== origin || event.type !== "agent_strategy_event") return false;
        const timestampMs = Date.parse(event.timestamp);
        if (fromMs !== undefined && timestampMs < fromMs) return false;
        if (toMs !== undefined && timestampMs >= toMs) return false;
        if (event.payload?.action !== "selected") return false;
        if (
          feedbackFilters.strategyCardId &&
          event.payload?.strategyCardId !== feedbackFilters.strategyCardId
        ) return false;
        if (
          feedbackFilters.strategyCardVersion !== undefined &&
          event.payload?.strategyCardVersion !== feedbackFilters.strategyCardVersion
        ) return false;
        return true;
      })
      .map((event) => event.payload?.taskId)
      .filter((taskId): taskId is string => typeof taskId === "string"),
  );
  const events = allEvents.filter((event) => {
    if (event.dataOrigin !== origin) return false;
    const timestampMs = Date.parse(event.timestamp);
    if (fromMs !== undefined && timestampMs < fromMs) return false;
    if (toMs !== undefined && timestampMs >= toMs) return false;
    if (feedbackFilters.platform && event.payload?.platform !== feedbackFilters.platform) return false;
    if (
      feedbackFilters.promptVersion &&
      event.payload?.templateVersion !== feedbackFilters.promptVersion
    ) {
      return false;
    }
    if (
      feedbackFilters.trigger &&
      event.type === "creator_feedback" &&
      event.payload?.trigger !== feedbackFilters.trigger
    ) {
      return false;
    }
    if (
      feedbackFilters.strategyCardId ||
      feedbackFilters.strategyCardVersion !== undefined
    ) {
      if (event.type === "agent_strategy_event") {
        if (
          feedbackFilters.strategyCardId &&
          event.payload?.strategyCardId !== feedbackFilters.strategyCardId
        ) return false;
        if (
          feedbackFilters.strategyCardVersion !== undefined &&
          event.payload?.strategyCardVersion !== feedbackFilters.strategyCardVersion
        ) return false;
      } else if (
        typeof event.payload?.taskId !== "string" ||
        !selectedStrategyTaskIdsForFilter.has(event.payload.taskId)
      ) {
        return false;
      }
    }
    return true;
  });
  const generationsStarted = events.filter((event) => event.type === "generation_start").length;
  const completed = events.filter((event) => event.type === "generation_complete");
  const generationsFailed = events.filter((event) => event.type === "generation_error").length;
  const copied = events.filter((event) => event.type === "hook_copied").length;
  const favs = events.filter((event) => event.type === "hook_favorited").length;
  const unfavs = events.filter((event) => event.type === "hook_unfavorited").length;
  const adopted = events.filter((event) => event.type === "hook_adopted").length;
  const unadopted = events.filter((event) => event.type === "hook_unadopted").length;
  const satisfactionEvents = events.filter((event) => event.type === "platform_satisfaction");
  const feedbackEvents = events.filter((event) => event.type === "creator_feedback");
  const submittedFeedback = feedbackEvents.filter((event) => event.payload?.status === "submitted");
  const strategyEvents = events.filter((event) => event.type === "agent_strategy_event");

  const hooksGenerated = completed.reduce(
    (sum, event) => sum + (Number(event.payload?.hookCount) || 0),
    0
  );
  const scoreSum = completed.reduce(
    (sum, event) => sum + (Number(event.payload?.avgScore) || 0),
    0
  );
  const durationSum = completed.reduce(
    (sum, event) => sum + (Number(event.payload?.durationMs) || 0),
    0
  );
  const satisfactionSum = satisfactionEvents.reduce(
    (sum, event) => sum + (Number(event.payload?.rating) || 0),
    0
  );

  const platformDistribution: Record<string, number> = {};
  const promptVersionDistribution: Record<string, number> = {};
  const dataOriginDistribution: Record<DashboardDataOrigin, number> = {
    real_user: 0,
    evaluation_set: 0,
    simulation: 0,
  };
  const badcaseDistribution: Record<string, number> = {};
  const platformMetricDraft: Record<
    string,
    {
      generations: number;
      hooksGenerated: number;
      clickScoreSum: number;
      badcaseCount: number;
    }
  > = {};

  completed.forEach((event) => {
    const platform = String(event.payload?.platform ?? "unknown");
    const templateVersion = String(event.payload?.templateVersion ?? "unknown");
    const hookCount = Number(event.payload?.hookCount) || 0;
    const avgClickScore =
      Number(event.payload?.avgClickScore) || (Number(event.payload?.avgScore) || 0) * 10;
    const badcaseTags = event.payload?.badcaseTags;

    platformDistribution[platform] = (platformDistribution[platform] ?? 0) + 1;
    promptVersionDistribution[templateVersion] =
      (promptVersionDistribution[templateVersion] ?? 0) + 1;

    const draft =
      platformMetricDraft[platform] ??
      {
        generations: 0,
        hooksGenerated: 0,
        clickScoreSum: 0,
        badcaseCount: 0,
      };
    draft.generations += 1;
    draft.hooksGenerated += hookCount;
    draft.clickScoreSum += avgClickScore;

    if (Array.isArray(badcaseTags)) {
      badcaseTags.forEach((tag) => {
        const key = String(tag);
        badcaseDistribution[key] = (badcaseDistribution[key] ?? 0) + 1;
        draft.badcaseCount += 1;
      });
    }

    platformMetricDraft[platform] = draft;
  });

  allEvents.forEach((event) => {
    dataOriginDistribution[event.dataOrigin] += 1;
  });

  const platformMetrics = Object.fromEntries(
    Object.entries(platformMetricDraft).map(([platform, metric]) => [
      platform,
      {
        generations: metric.generations,
        hooksGenerated: metric.hooksGenerated,
        avgClickScore:
          metric.generations > 0 ? round(metric.clickScoreSum / metric.generations) : 0,
        badcaseCount: metric.badcaseCount,
      },
    ])
  );

  const hooksFavorited = Math.max(0, favs - unfavs);
  const hooksAdopted = Math.max(0, adopted - unadopted);

  const uniqueStrategyShown = new Set(
    strategyEvents
      .filter((event) => event.payload?.action === "shown")
      .map((event) =>
        [
          event.payload?.presentationId,
          event.payload?.strategyCardId,
          event.payload?.strategyCardVersion,
        ].join(":"),
      ),
  );
  const selectedStrategyEvents = strategyEvents.filter(
    (event) => event.payload?.action === "selected",
  );
  const ignoredStrategyEvents = strategyEvents.filter(
    (event) => event.payload?.action === "ignored",
  );
  const strategyFeedbackEvents = strategyEvents.filter(
    (event) => event.payload?.action === "feedback",
  );
  const selectedStrategyTaskIds = new Set(
    selectedStrategyEvents
      .map((event) => event.payload?.taskId)
      .filter((taskId): taskId is string => typeof taskId === "string" && taskId.length > 0),
  );
  const completedStrategyTasks = new Set(
    completed
      .map((event) => event.payload?.taskId)
      .filter(
        (taskId): taskId is string =>
          typeof taskId === "string" && selectedStrategyTaskIds.has(taskId),
      ),
  );
  const adoptedStrategyTasks = new Set(
    events
      .filter((event) => event.type === "hook_adopted")
      .map((event) => event.payload?.taskId)
      .filter(
        (taskId): taskId is string =>
          typeof taskId === "string" && selectedStrategyTaskIds.has(taskId),
      ),
  );
  const strategySatisfaction = satisfactionEvents.filter(
    (event) =>
      typeof event.payload?.taskId === "string" &&
      selectedStrategyTaskIds.has(event.payload.taskId),
  );
  const strategyBadcaseTags = completed
    .filter(
      (event) =>
        typeof event.payload?.taskId === "string" &&
        selectedStrategyTaskIds.has(event.payload.taskId),
    )
    .flatMap((event) =>
      Array.isArray(event.payload?.badcaseTags)
        ? event.payload.badcaseTags.map(String)
        : [],
    );
  const strategyFitDistribution: Record<string, number> = {};
  const strategyNotApplicableReasonDistribution: Record<string, number> = {};
  strategyFeedbackEvents.forEach((event) => {
    const fit = event.payload?.strategyFit;
    if (typeof fit === "string") {
      strategyFitDistribution[fit] = (strategyFitDistribution[fit] ?? 0) + 1;
    }
    const reason = event.payload?.notApplicableReason;
    if (typeof reason === "string") {
      strategyNotApplicableReasonDistribution[reason] =
        (strategyNotApplicableReasonDistribution[reason] ?? 0) + 1;
    }
  });

  const shownPromptIds = new Set(
    feedbackEvents
      .filter((event) => event.payload?.status === "shown")
      .map((event) => String(event.payload?.promptId)),
  );
  const submittedPromptIds = new Set(
    submittedFeedback.map((event) => String(event.payload?.promptId)),
  );
  const linkedSubmittedPromptCount = [...submittedPromptIds].filter((promptId) =>
    shownPromptIds.has(promptId),
  ).length;
  const skippedPromptIds = new Set(
    feedbackEvents
      .filter((event) => event.payload?.status === "skipped")
      .map((event) => String(event.payload?.promptId)),
  );
  const completedTaskIds = new Set(
    completed
      .map((event) => event.payload?.taskId)
      .filter((taskId): taskId is string => typeof taskId === "string" && taskId.length > 0),
  );
  const confirmedUsageTaskIds = new Set(
    submittedFeedback
      .filter(
        (event) =>
          event.payload?.trigger === "adoption" &&
          ["direct_use", "light_edit", "heavy_rewrite"].includes(
            String(event.payload?.usageOutcome),
          ),
      )
      .map((event) => event.payload?.taskId)
      .filter((taskId): taskId is string => typeof taskId === "string" && taskId.length > 0),
  );
  const usageOutcomeDistribution: Record<string, number> = {};
  const reasonDistribution: Record<string, number> = {};
  const feedbackTriggerDistribution: Record<string, number> = {};
  const feedbackPlatformDistribution: Record<string, number> = {};
  const feedbackPromptVersionDistribution: Record<string, number> = {};
  const modelHumanAlignment = Object.fromEntries(
    COMPARABLE_FEEDBACK_TAGS.map((tag) => [
      tag,
      { agreed: 0, missedByModel: 0, modelOnly: 0 },
    ]),
  ) as DashboardSummary["feedback"]["modelHumanAlignment"];

  submittedFeedback.forEach((event) => {
    const usageOutcome = event.payload?.usageOutcome;
    if (typeof usageOutcome === "string") {
      usageOutcomeDistribution[usageOutcome] = (usageOutcomeDistribution[usageOutcome] ?? 0) + 1;
    }
    const trigger = String(event.payload?.trigger ?? "unknown");
    feedbackTriggerDistribution[trigger] = (feedbackTriggerDistribution[trigger] ?? 0) + 1;
    const platform = event.payload?.platform;
    if (typeof platform === "string") {
      feedbackPlatformDistribution[platform] = (feedbackPlatformDistribution[platform] ?? 0) + 1;
    }
    const promptVersion = event.payload?.templateVersion;
    if (typeof promptVersion === "string") {
      feedbackPromptVersionDistribution[promptVersion] =
        (feedbackPromptVersionDistribution[promptVersion] ?? 0) + 1;
    }

    const humanTags = new Set(
      Array.isArray(event.payload?.reasonTags)
        ? event.payload.reasonTags.filter((tag): tag is string => typeof tag === "string")
        : [],
    );
    const modelTags = new Set(
      Array.isArray(event.payload?.modelBadcaseTags)
        ? event.payload.modelBadcaseTags.filter((tag): tag is string => typeof tag === "string")
        : [],
    );
    humanTags.forEach((tag) => {
      reasonDistribution[tag] = (reasonDistribution[tag] ?? 0) + 1;
    });
    COMPARABLE_FEEDBACK_TAGS.forEach((tag) => {
      const human = humanTags.has(tag);
      const model = modelTags.has(tag);
      if (human && model) modelHumanAlignment[tag].agreed += 1;
      else if (human) modelHumanAlignment[tag].missedByModel += 1;
      else if (model) modelHumanAlignment[tag].modelOnly += 1;
    });
  });

  return {
    topicFunnel: {
      queued: events.filter((event) => event.type === "topic_queued").length,
      angles: events.filter((event) => event.type === "topic_angle_generated").length,
      adopted: events.filter((event) => event.type === "topic_angle_adopted").length,
      plans: events.filter((event) => event.type === "topic_plan_generated").length,
      spinoffs: events.filter((event) => event.type === "topic_spinoff_created").length,
    },
    totals: {
      events: events.length,
      generationsStarted,
      generationsCompleted: completed.length,
      generationsFailed,
      hooksGenerated,
      hooksCopied: copied,
      hooksFavorited,
      hooksAdopted,
      satisfactionCount: satisfactionEvents.length,
    },
    rates: {
      completionRate: rate(completed.length, generationsStarted),
      favoriteRate: rate(hooksFavorited, hooksGenerated),
      adoptionRate: rate(hooksAdopted, hooksGenerated),
      copyRate: rate(copied, hooksGenerated),
    },
    averages: {
      avgScore: completed.length > 0 ? round(scoreSum / completed.length) : 0,
      avgDurationMs: completed.length > 0 ? Math.round(durationSum / completed.length) : 0,
      avgPlatformSatisfaction:
        satisfactionEvents.length > 0 ? round(satisfactionSum / satisfactionEvents.length) : 0,
    },
    platformDistribution,
    promptVersionDistribution,
    dataOriginDistribution,
    badcaseDistribution,
    platformMetrics,
    feedback: {
      totals: {
        promptsShown: shownPromptIds.size,
        submitted: submittedPromptIds.size,
        skipped: skippedPromptIds.size,
        linkedCompletedTasks: completedTaskIds.size,
        totalCompletedTasks: completed.length,
        tasksWithConfirmedUsage: [...confirmedUsageTaskIds].filter((id) => completedTaskIds.has(id)).length,
      },
      responseRate: rate(linkedSubmittedPromptCount, shownPromptIds.size),
      taskCoverageRate: rate(completedTaskIds.size, completed.length),
      taskAdoptionRate: rate([...confirmedUsageTaskIds].filter((id) => completedTaskIds.has(id)).length, completedTaskIds.size),
      usageOutcomeDistribution,
      reasonDistribution,
      triggerDistribution: feedbackTriggerDistribution,
      platformDistribution: feedbackPlatformDistribution,
      promptVersionDistribution: feedbackPromptVersionDistribution,
      modelHumanAlignment,
    },
    strategies: {
      totals: {
        uniqueShown: uniqueStrategyShown.size,
        selected: selectedStrategyEvents.length,
        ignored: ignoredStrategyEvents.length,
        feedback: strategyFeedbackEvents.length,
        selectedTasks: selectedStrategyTaskIds.size,
        completedTasks: completedStrategyTasks.size,
        adoptedTasks: adoptedStrategyTasks.size,
        badcaseCount: strategyBadcaseTags.length,
        platformMismatchCount: strategyBadcaseTags.filter(
          (tag) => tag === "platform_mismatch",
        ).length,
      },
      selectionRate: rate(selectedStrategyEvents.length, uniqueStrategyShown.size),
      generationCompletionRate: rate(
        completedStrategyTasks.size,
        selectedStrategyTaskIds.size,
      ),
      taskAdoptionRate: rate(adoptedStrategyTasks.size, selectedStrategyTaskIds.size),
      avgSatisfaction:
        strategySatisfaction.length > 0
          ? round(
              strategySatisfaction.reduce(
                (sum, event) => sum + (Number(event.payload?.rating) || 0),
                0,
              ) / strategySatisfaction.length,
            )
          : 0,
      fitDistribution: strategyFitDistribution,
      notApplicableReasonDistribution: strategyNotApplicableReasonDistribution,
      observationalWarning: "观察性数据，不代表因果；未经生产随机对照验证，不能推断提升效果。",
    },
    recentEvents: events.slice(-20).reverse(),
  };
}

export async function getDashboardSummary(
  origin: DashboardDataOrigin = "real_user",
  feedbackFilters: DashboardFeedbackFilters = {},
): Promise<DashboardSummary> {
  const events = await readDashboardEvents();
  return summarizeDashboardEvents(events, origin, feedbackFilters);
}

/** Public summaries contain aggregate numbers only, never individual events or text. */
export function publicDashboardSummary(summary: DashboardSummary): DashboardSummary {
  return {
    totals: summary.totals,
    rates: summary.rates,
    averages: summary.averages,
    platformDistribution: summary.platformDistribution,
    promptVersionDistribution: summary.promptVersionDistribution,
    dataOriginDistribution: summary.dataOriginDistribution,
    badcaseDistribution: summary.badcaseDistribution,
    platformMetrics: summary.platformMetrics,
    feedback: summary.feedback,
    strategies: summary.strategies,
    topicFunnel: summary.topicFunnel,
    recentEvents: [],
  };
}
