import assert from "node:assert/strict";
import test from "node:test";
import { generateTopicProgression, ProgressionInputError, validateProgressionInput } from "./progression.ts";

const input = { mode: "angles" as const, topic: "厨房收纳", platform: "xiaohongshu", contentType: "video" };
test("validates topic inputs and rejects sensitive details", () => {
  assert.throws(() => validateProgressionInput({ ...input, topic: "" }), ProgressionInputError);
  assert.throws(() => validateProgressionInput({ ...input, factConstraints: ["13800138000"] }), ProgressionInputError);
  assert.throws(() => validateProgressionInput({ ...input, mode: "plan" }), ProgressionInputError);
});
test("generates exactly three ordered angles and removes invented numerical claims", async () => {
  const angles = ["conflict_scene", "counter_intuitive", "concrete_constraint"].map((angleType) => ({
    angleType, label: "具体切口", framedTopic: "节省30%厨房时间", suggestedAudience: "做饭新手",
    rationale: "更具体的场景", factSlotPrompt: "你的真实耗时是什么？",
  }));
  const output = await generateTopicProgression(input, { provider: { generate: async () => ({ angles }) } });
  assert.ok(Array.isArray(output));
  assert.equal(output.length, 3);
  assert.ok(output.every((angle) => !/30%/.test(angle.framedTopic)));
});
test("ties the plan to the chosen hook with placeholders and three distinct follow-ups", async () => {
  const plan = { bridgeSentence: "两年就能改善", beats: [
    { goal: "铺垫", outline: "先说场景" }, { goal: "细节", outline: "再给办法" },
  ], engagementCue: "你会先改哪里？", followUpTopics: [
    { type: "pitfall", title: "避坑", relation: "从起点开始" },
    { type: "deep_dive", title: "细节", relation: "延续" },
    { type: "variant", title: "变体", relation: "不同情况" },
  ] };
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan", adoptedHookId: "h1", adoptedHookText: "开头" }), {
    provider: { generate: async () => ({ plans: [plan] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.equal(output.basedOnHookId, "h1");
  assert.match(output.bridgeSentence, /填入真实数据/);
  assert.match(output.beats[0]!.factPlaceholder ?? "", /填入/);
  assert.equal(output.followUpTopics.length, 3);
});

test("replaces model-invented figures even when another number is grounded", async () => {
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    topic: "2026年写周报", adoptedHookId: "h2", adoptedHookText: "2026年周报怎么写" }), {
    provider: { generate: async () => ({ plans: [{ bridgeSentence: "2026年坚持两年就能改善",
      beats: [{ goal: "开场", outline: "先看现状" }, { goal: "后续", outline: "再给步骤" }], engagementCue: "你会先做什么？",
      followUpTopics: [{ type: "pitfall", title: "避坑", relation: "起点" },
        { type: "deep_dive", title: "深挖", relation: "延伸" }, { type: "variant", title: "变体", relation: "不同场景" }] }] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.match(output.bridgeSentence, /2026年坚持\[填入真实数据\]/);
});
