import { AgentQuotaError, consumeIpQuota } from "@/lib/agent/quota";
import { getAgentRepository } from "@/lib/agent/repository";
import { digestTrustedClientIp, RequestIdentityConfigError } from "@/lib/requestIdentity";
import { classicGenerationQuotaFromEnv } from "@/lib/generation/quota";
import { handleAnalyzeImageRequest } from "@/lib/imageAnalysis";

export const runtime = "nodejs";
export const maxDuration = 35;

export async function POST(request: Request): Promise<Response> {
  try {
    const ipDigest = digestTrustedClientIp(request, process.env, process.env.NODE_ENV === "production");
    const repository = getAgentRepository();
    await repository.initialize();
    const quota = classicGenerationQuotaFromEnv(process.env);
    await repository.transaction((state) => consumeIpQuota(
      state, { ipDigest }, "image_analysis", new Date(),
      { windowMs: quota.windowMs, limit: quota.ipGenerations },
    ), { ipDigest });
  } catch (error) {
    if (error instanceof AgentQuotaError) return Response.json(
      { error: "请求太频繁", message: "图片识别次数已用完，请稍后重试。" },
      { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } },
    );
    if (error instanceof RequestIdentityConfigError) return Response.json(
      { error: "图片识别暂不可用", message: "服务配置尚未完成，请稍后重试。" }, { status: 503 },
    );
    return Response.json({ error: "图片识别暂不可用", message: "请稍后重试。" }, { status: 503 });
  }
  return handleAnalyzeImageRequest(request, {
    apiKey: process.env.ARK_API_KEY,
    model: process.env.ARK_MODEL_ID,
  });
}
