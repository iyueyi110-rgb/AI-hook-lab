import assert from "node:assert/strict";
import test from "node:test";
import { MemoryAgentRepository } from "../agent/repository.ts";
import { createTopicProgressionHandler } from "./progression-http.ts";

const payload = { mode: "angles", topic: "如何做周报", platform: "douyin", contentType: "video" };
const env = { NODE_ENV: "test", DEEPSEEK_API_KEY: "test-key", AGENT_IP_HASH_SECRET: "test-secret",
  AGENT_TRUSTED_IP_HEADER: "x-real-ip", CLASSIC_QUOTA_IP_GENERATIONS: "1" } as NodeJS.ProcessEnv;
function post(body: unknown = payload, origin = "https://example.test") {
  return new Request("https://example.test/api/topic-progression", { method: "POST",
    headers: { origin, host: "example.test", "content-type": "application/json", "x-real-ip": "203.0.113.2" }, body: JSON.stringify(body) });
}
test("topic progression rejects cross-origin and invalid input before model calls", async () => {
  let calls = 0;
  const handler = createTopicProgressionHandler({ env, repository: new MemoryAgentRepository(), generate: async () => { calls++; return []; } });
  assert.equal((await handler(post(payload, "https://elsewhere.test"))).status, 403);
  assert.equal((await handler(post({ ...payload, topic: "" }))).status, 400);
  assert.equal(calls, 0);
});
test("topic progression limits trusted IP and persists only hashed usage", async () => {
  const repository = new MemoryAgentRepository();
  const handler = createTopicProgressionHandler({ env, repository, generate: async () => [] });
  assert.equal((await handler(post())).status, 200);
  const response = await handler(post());
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) >= 1);
  const stored = await repository.read();
  assert.doesNotMatch(JSON.stringify(stored), /203\.0\.113\.2|如何做周报/);
});

test("topic progression rejects oversized bodies without provider work", async () => {
  let calls = 0;
  const handler = createTopicProgressionHandler({ env, repository: new MemoryAgentRepository(), generate: async () => { calls++; return []; } });
  assert.equal((await handler(post({ ...payload, unused: "x".repeat(20_000) }))).status, 413);
  assert.equal(calls, 0);
});
