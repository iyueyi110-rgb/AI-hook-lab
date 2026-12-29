import { handleTopicProgressionRequest } from "@/lib/generation/progression-http";

export const runtime = "nodejs";
export const maxDuration = 35;

export async function POST(request: Request): Promise<Response> {
  return handleTopicProgressionRequest(request);
}
