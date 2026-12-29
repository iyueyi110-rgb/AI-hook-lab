import { AgentQuotaError, consumeIpQuota } from "../agent/quota.ts";
import { getAgentRepository, type AgentRepository } from "../agent/repository.ts";
import { classicGenerationQuotaFromEnv } from "./quota.ts";
import { mapGenerationError } from "./http.ts";
import { digestTrustedClientIp, RequestIdentityConfigError } from "../requestIdentity.ts";
import { isSameOriginRequest } from "../sameOrigin.ts";
import { GenerationError } from "./service.ts";
import { generateTopicProgression, ProgressionInputError, validateProgressionInput } from "./progression.ts";

export function createTopicProgressionHandler(options: {
  env?: NodeJS.ProcessEnv;
  repository?: AgentRepository;
  generate?: typeof generateTopicProgression;
} = {}) {
  const env = options.env ?? process.env;
  const generate = options.generate ?? generateTopicProgression;
  let repository = options.repository;
  return async (request: Request): Promise<Response> => {
    if (!isSameOriginRequest(request)) return Response.json({ error: "请求来源不匹配" }, { status: 403 });
    if (!env.DEEPSEEK_API_KEY) return Response.json({ error: "生成服务尚未配置" }, { status: 503 });
    try {
      const input = validateProgressionInput(await request.json());
      const ipDigest = digestTrustedClientIp(request, env, env.NODE_ENV === "production" || env.VERCEL_ENV === "production");
      repository ??= getAgentRepository();
      await repository.initialize();
      const quota = classicGenerationQuotaFromEnv(env);
      await repository.transaction((state) => consumeIpQuota(state, { ipDigest }, "topic_progression", new Date(),
        { windowMs: quota.windowMs, limit: quota.ipGenerations }), { ipDigest });
      return Response.json(await generate(input, { apiKey: env.DEEPSEEK_API_KEY }));
    } catch (error) {
      if (error instanceof ProgressionInputError || error instanceof SyntaxError) return Response.json({ error: "输入无效", message: error.message }, { status: 400 });
      if (error instanceof AgentQuotaError) return Response.json({ error: "尝试次数较多", message: "请稍后重试。" }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } });
      if (error instanceof RequestIdentityConfigError) return Response.json({ error: "服务暂不可用" }, { status: 503 });
      if (error instanceof GenerationError) {
        const mapped = mapGenerationError(error);
        return Response.json({ error: mapped.error, message: mapped.message }, { status: mapped.status });
      }
      return Response.json({ error: "服务暂不可用", message: "请稍后重试。" }, { status: 503 });
    }
  };
}
export const handleTopicProgressionRequest = createTopicProgressionHandler();
