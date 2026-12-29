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


test("keeps idioms and grounded equivalent Chinese numerals without allowing invented figures", async () => {
  const response = { plans: [{ bridgeSentence: "一年四季都要整理，近几年更多人提到事半功倍；百元内改造，两年回本",
    beats: [{ goal: "素材", outline: "100元预算" }, { goal: "做法", outline: "两年回本" }],
    engagementCue: "你会怎么做？", followUpTopics: [
      { type: "pitfall", title: "避坑", relation: "起点" },
      { type: "deep_dive", title: "深挖", relation: "延伸" },
      { type: "variant", title: "变体", relation: "不同场景" },
    ] }] };
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    factConstraints: ["预算实际是 100 元"], adoptedHookId: "h3", adoptedHookText: "厨房改造怎么做" }), {
    provider: { generate: async () => response },
  });
  assert.ok(!Array.isArray(output));
  assert.match(output.bridgeSentence, /一年四季.*近几年.*事半功倍.*百元内/);
  assert.match(output.bridgeSentence, /填入真实数据/);
  assert.equal(output.beats[0]!.outline, "100元预算");
  assert.match(output.beats[1]!.outline, /填入真实数据/);
});

test("accepts short labels and truncates long labels without losing platform context", async () => {
  const angles = ["conflict_scene", "counter_intuitive", "concrete_constraint"].map((angleType) => ({
    angleType, label: "新手用这个办法快速打理厨房空间与客厅阳台收纳", framedTopic: "厨房收纳", suggestedAudience: "新手", rationale: "有具体场景", factSlotPrompt: "说出实际细节",
  }));
  let prompt = "";
  const output = await generateTopicProgression(input, { provider: { generate: async ({ promptBundle }) => {
    prompt = promptBundle.userPrompt;
    return { angles };
  } } });
  assert.ok(Array.isArray(output));
  assert.equal([...output[0]!.label].length, 16);
  assert.match(prompt, /小红书/);
  assert.match(prompt, /视频/);
});

test("does not ground a smaller amount from the suffix of a larger confirmed amount", async () => {
  const response = { plans: [{ bridgeSentence: "两百元可以完成，1200元才是实际预算",
    beats: [{ goal: "素材", outline: "先说实际预算" }, { goal: "做法", outline: "再讲办法" }], engagementCue: "你怎么想？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "前置" },
      { type: "deep_dive", title: "深挖", relation: "后续" }, { type: "variant", title: "变体", relation: "不同人群" }] }] };
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    factConstraints: ["确认花费 1200元"], adoptedHookId: "h4", adoptedHookText: "收纳成本" }), {
    provider: { generate: async () => response },
  });
  assert.ok(!Array.isArray(output));
  assert.match(output.bridgeSentence, /^\[填入真实数据\]可以完成，1200元才是实际预算$/);
});


test("keeps a confirmed year when a month follows it", async () => {
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    factConstraints: ["2024年3月开始"], adoptedHookId: "date", adoptedHookText: "真实时间" }), {
    provider: { generate: async () => ({ plans: [{ bridgeSentence: "2024年3月开始",
      beats: [{ goal: "铺垫", outline: "2024年3月回顾" }, { goal: "总结", outline: "再看变化" }], engagementCue: "你会如何回顾？",
      followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
        { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.equal(output.bridgeSentence, "2024年3月开始");
  assert.equal(output.beats[0]!.outline, "2024年3月回顾");
});

test("does not mistake a partial ten-thousand amount for the confirmed total", async () => {
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    factConstraints: ["实际花费2万5000元"], adoptedHookId: "amount", adoptedHookText: "实际支出" }), {
    provider: { generate: async () => ({ plans: [{ bridgeSentence: "花了2万，账单是2万5000元",
      beats: [{ goal: "铺垫", outline: "先讲实际数字" }, { goal: "总结", outline: "再聊做法" }], engagementCue: "你会怎么记？",
      followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
        { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.match(output.bridgeSentence, /^花了\[填入真实数据\]，账单是2万5000元$/);
});

test("does not combine amounts across a line break", async () => {
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
    factConstraints: ["花费2万", "用了3年"], adoptedHookId: "lines", adoptedHookText: "真实数字" }), {
    provider: { generate: async () => ({ plans: [{ bridgeSentence: "2万\n3年",
      beats: [{ goal: "铺垫", outline: "先讲投入" }, { goal: "总结", outline: "再讲变化" }], engagementCue: "你会怎么做？",
      followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
        { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.equal(output.bridgeSentence, "2万\n3年");
});

test("checks shorthand amounts as whole claims rather than partial prefixes", async () => {
  const payload = (bridgeSentence: string) => ({ plans: [{ bridgeSentence,
    beats: [{ goal: "铺垫", outline: "先讲投入" }, { goal: "总结", outline: "再讲变化" }], engagementCue: "你会怎么做？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
      { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] });
  const inputWithFact = validateProgressionInput({ ...input, mode: "plan", factConstraints: ["实际花费2万5"],
    adoptedHookId: "short", adoptedHookText: "真实数字" });
  const grounded = await generateTopicProgression(inputWithFact, { provider: { generate: async () => payload("实际花费2万5") } });
  assert.ok(!Array.isArray(grounded));
  assert.equal(grounded.bridgeSentence, "实际花费2万5");
  const unsupported = await generateTopicProgression(validateProgressionInput({ ...inputWithFact, factConstraints: ["花费2万7000元"] }), {
    provider: { generate: async () => payload("仅花费2万5") },
  });
  assert.ok(!Array.isArray(unsupported));
  assert.match(unsupported.bridgeSentence, /填入真实数据/);
});

test("does not let prices validate multipliers or partial decimal totals", async () => {
  const payload = (bridgeSentence: string) => ({ plans: [{ bridgeSentence,
    beats: [{ goal: "铺垫", outline: "先讲成本" }, { goal: "总结", outline: "再讲做法" }], engagementCue: "你怎么做？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
      { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] });
  for (const [fact, bridgeSentence, expected] of [
    ["花费2万5000元", "改善2万5000倍", "改善[填入真实数据]"],
    ["花费2万5000.50元", "花费2万5000", "花费[填入真实数据]"],
  ]) {
    const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan", factConstraints: [fact],
      adoptedHookId: "cost", adoptedHookText: "实际成本" }), { provider: { generate: async () => payload(bridgeSentence) } });
    assert.ok(!Array.isArray(output));
    assert.equal(output.bridgeSentence, expected);
  }
});

test("separates per-unit prices and flags unsupported full-width spaced percentages", async () => {
  const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan", factConstraints: ["设备单价2万元"],
    adoptedHookId: "device", adoptedHookText: "设备价格" }), {
    provider: { generate: async () => ({ plans: [{ bridgeSentence: "设备2万一台，但提升30　%",
      beats: [{ goal: "铺垫", outline: "先讲设备" }, { goal: "总结", outline: "再讲依据" }], engagementCue: "你怎么想？",
      followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
        { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] }) },
  });
  assert.ok(!Array.isArray(output));
  assert.equal(output.bridgeSentence, "设备2万一台，但提升[填入真实数据]");
});

test("a shorthand amount before prose is not downgraded to a smaller confirmed price", async () => {
  const payload = { plans: [{ bridgeSentence: "2万五买设备",
    beats: [{ goal: "铺垫", outline: "先讲预算" }, { goal: "总结", outline: "再看设备" }], engagementCue: "你会怎么选？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
      { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] };
  for (const [fact, expected] of [["预算2万元", "[填入真实数据]买设备"], ["预算2万五", "2万五买设备"]]) {
    const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan", factConstraints: [fact],
      adoptedHookId: "short-prose", adoptedHookText: "预算" }), { provider: { generate: async () => payload } });
    assert.ok(!Array.isArray(output));
    assert.equal(output.bridgeSentence, expected);
  }
});

test("distinguishes headcount, per-unit wording and confirmed shorthand followed by 次", async () => {
  const payload = (bridgeSentence: string) => ({ plans: [{ bridgeSentence,
    beats: [{ goal: "铺垫", outline: "先讲数量" }, { goal: "总结", outline: "再讲过程" }], engagementCue: "你怎么想？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
      { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] });
  for (const [fact, phrase, expected] of [
    ["确认2万五", "共有2万五百人", "共有[填入真实数据]"],
    ["单价2万元", "设备2万一次", "设备2万一次"],
    ["单价2万五一次", "设备2万五一次", "设备2万五一次"],
  ]) {
    const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan",
      factConstraints: [fact], adoptedHookId: "measure", adoptedHookText: "设备数量" }), {
      provider: { generate: async () => payload(phrase) },
    });
    assert.ok(!Array.isArray(output));
    assert.equal(output.bridgeSentence, expected);
  }
});

test("does not confuse play counts or Taiwan-dollar budgets with per-unit counters", async () => {
  const payload = (bridgeSentence: string) => ({ plans: [{ bridgeSentence,
    beats: [{ goal: "铺垫", outline: "先讲数值" }, { goal: "总结", outline: "再讲依据" }], engagementCue: "你怎么想？",
    followUpTopics: [{ type: "pitfall", title: "避坑", relation: "此前" },
      { type: "deep_dive", title: "深挖", relation: "继续" }, { type: "variant", title: "变体", relation: "替代" }] }] });
  for (const [fact, phrase, expected] of [
    ["确认播放2万次", "播放2万五次", "播放[填入真实数据]"],
    ["预算2万五台币", "预算2万", "预算[填入真实数据]"],
    ["预算2万五台币", "预算2万五台币", "预算2万五台币"],
  ]) {
    const output = await generateTopicProgression(validateProgressionInput({ ...input, mode: "plan", factConstraints: [fact],
      adoptedHookId: "unit", adoptedHookText: "真实数字" }), { provider: { generate: async () => payload(phrase) } });
    assert.ok(!Array.isArray(output));
    assert.equal(output.bridgeSentence, expected);
  }
});
