import { AgentQuotaError, consumeIpQuota } from "../agent/quota.ts";
import {
  getAgentRepository,
  type AgentRepository,
} from "../agent/repository.ts";
import { DatabaseNotConfiguredError, isDatabaseMigrationMissingError } from "../persistence.ts";
import { isSameOriginRequest } from "../sameOrigin.ts";
import {
  normalizeAnalyticsTaskId,
  persistGenerationComplete,
  persistGenerationFailure,
  persistGenerationStart,
} from "../candidateAnalytics.ts";
import {
  digestTrustedClientIp,
  RequestIdentityConfigError,
} from "../requestIdentity.ts";
import type { GenerateRequest } from "../types.ts";
import {
  ClassicRequestError,
  generateClassicHooks,
  normalizeClassicRequest,
} from "./hooks.ts";
import { mapGenerationError } from "./http.ts";
import { classicGenerationQuotaFromEnv } from "./quota.ts";
import { GenerationError } from "./service.ts";
import { GENERATION_ERROR_COPY } from "../../content/copy.ts";

interface ClassicGenerateHandlerOptions {
  env?: NodeJS.ProcessEnv;
  production?: boolean;
  repository?: AgentRepository;
  now?: () => Date;
  generate?: typeof generateClassicHooks;
}

function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

function providerError(error: GenerationError): Response {
  const response = mapGenerationError(error);
  return json(
    { error: response.error, message: response.message },
    response.status,
  );
}

function createTaskId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function unavailablePersistence(error: unknown): boolean {
  if (error instanceof DatabaseNotConfiguredError || isDatabaseMigrationMissingError(error)) return true;
  const code = error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "";
  return ["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "57P01", "53300"].includes(code)
    || code.startsWith("08");
}

export function createClassicGenerateHandler(options: ClassicGenerateHandlerOptions = {}) {
  const env = options.env ?? process.env;
  const production = options.production
    ?? (env.NODE_ENV === "production" || env.VERCEL_ENV === "production");
  const now = options.now ?? (() => new Date());
  const generate = options.generate ?? generateClassicHooks;
  const quota = classicGenerationQuotaFromEnv(env);
  const candidateAnalyticsEnabled = env.NODE_ENV !== "test" || Boolean(env.CANDIDATE_ANALYTICS_STORE_PATH?.trim());
  let repository = options.repository;
  let ready: Promise<void> | undefined;

  async function reserveQuota(request: Request): Promise<void> {
    const ipDigest = digestTrustedClientIp(request, env, production);
    repository ??= getAgentRepository();
    ready ??= repository.initialize();
    await ready;
    await repository.transaction(
      (state) => consumeIpQuota(
        state,
        { ipDigest },
        "classic_generation",
        now(),
        { windowMs: quota.windowMs, limit: quota.ipGenerations },
      ),
      { ipDigest },
    );
  }

  return async function handleClassicGenerateRequest(request: Request): Promise<Response> {
    if (!isSameOriginRequest(request)) return json({ error: "请求来源不匹配" }, 403);
    const apiKey = env.DEEPSEEK_API_KEY;
    if (!apiKey) return providerError(new GenerationError("missing_key"));

    let body: GenerateRequest;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      body = parsed as GenerateRequest;
    } catch {
      return json(
        { error: "提交的信息不完整", message: "请刷新页面后重新填写并尝试。" },
        400,
      );
    }

    try {
      const normalized = normalizeClassicRequest({
        ...body,
        taskId: normalizeAnalyticsTaskId(body.taskId) ?? createTaskId(),
      });
      await reserveQuota(request);
      const taskId = normalized.taskId as string;
      const startedAt = new Date().toISOString();
      const trackCandidates = candidateAnalyticsEnabled && !(normalized.count === 3 && normalized.rewriteSource);
      if (trackCandidates) {
        await persistGenerationStart({ taskId, request: normalized, startedAt, env }).catch((error) => {
          console.error("[candidate-analytics] generation start persistence failed", error);
        });
      }
      try {
        const response = await generate({ request: normalized, apiKey });
        const responseWithTask = { ...response, taskId };
        const trackCandidates = candidateAnalyticsEnabled && !(normalized.count === 3 && normalized.rewriteSource);
      if (trackCandidates) {
          await persistGenerationComplete({
            taskId,
            request: normalized,
            response: responseWithTask,
            startedAt,
            env,
          }).catch((error) => {
            console.error("[candidate-analytics] generation completion persistence failed", error);
          });
        }
        return json(responseWithTask);
      } catch (error) {
        const trackCandidates = candidateAnalyticsEnabled && !(normalized.count === 3 && normalized.rewriteSource);
      if (trackCandidates) {
          await persistGenerationFailure({ taskId, request: normalized, startedAt, env }).catch((persistenceError) => {
            console.error("[candidate-analytics] generation failure persistence failed", persistenceError);
          });
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof ClassicRequestError) {
        return json({ error: error.title, message: error.message }, 400);
      }
      if (error instanceof AgentQuotaError) {
        return json(
          { error: "尝试次数较多", message: "这一时段的生成次数已用完，请稍后再试。" },
          429,
          { "Retry-After": String(error.retryAfterSeconds) },
        );
      }
      if (error instanceof RequestIdentityConfigError || unavailablePersistence(error)) {
        return json(
          { error: "生成服务暂不可用", message: "服务配置尚未完成，请稍后重试或联系维护者。" },
          503,
        );
      }
      if (error instanceof GenerationError) return providerError(error);
      return json(
        { error: GENERATION_ERROR_COPY.failedTitle, message: GENERATION_ERROR_COPY.failedMessage },
        500,
      );
    }
  };
}

export const handleClassicGenerateRequest = createClassicGenerateHandler();
