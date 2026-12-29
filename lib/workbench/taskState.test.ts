import assert from "node:assert/strict";
import test from "node:test";
import type { HookResult } from "../types.ts";
import { adoptVariantInBatch, freezeBrief, isBriefDirty, replaceWithVariant, restoreReplacedHook, setFinalChoice, withTaskSnapshot } from "./taskState.ts";

const brief = freezeBrief({ topic: "  给新手讲周报  ", platform: "xiaohongshu", contentType: "tutorial",
  targetAudience: "  职场新人 ", wordLimit: 80, imageDescription: "  一张文字截图  ", factConstraints: [" 已确认的真实例子 "] });
const hook: HookResult = { id: "original", text: "第一版", style: "场景", reasoning: "有例子" };
const variant: HookResult = { id: "variant", text: "改写版", style: "场景", reasoning: "更短" };

test("frozen brief preserves only confirmed facts and compares every generation setting", () => {
  assert.deepEqual(brief.factConstraints, ["已确认的真实例子"]);
  assert.equal(brief.topic, "给新手讲周报");
  assert.equal(isBriefDirty({ ...brief, factConstraints: [" 已确认的真实例子 "] }, brief), false);
  for (const change of [{ topic: "新话题" }, { platform: "douyin" as const }, { contentType: "video" as const },
    { targetAudience: "主管" }, { wordLimit: 100 }, { imageDescription: undefined }, { factConstraints: [] }]) {
    assert.equal(isBriefDirty({ ...brief, ...change }, brief), true);
  }
});

test("variant replacement retains the original, three directions and final choice across JSON storage", () => {
  const prepared = { ...hook, variants: [variant] };
  const replaced = replaceWithVariant({ ...prepared, adopted: true }, variant);
  const stored = JSON.parse(JSON.stringify(replaced)) as HookResult;
  assert.equal(stored.originalHook?.text, hook.text);
  assert.equal(stored.variants?.[0]?.text, variant.text);
  assert.equal(stored.adopted, true);
  assert.equal(restoreReplacedHook(stored).text, hook.text);
  assert.equal(restoreReplacedHook(stored).adopted, true);
  const task = setFinalChoice({ rootTaskId: "root", frozenBrief: brief }, hook);
  assert.equal(task.adoptedHookId, hook.id);
  assert.equal(withTaskSnapshot({ hooks: [stored], topic: brief.topic, platform: brief.platform,
    contentType: brief.contentType, generatedAt: "2026-01-01" }, task).rootTaskId, "root");
});


test("adopting an already replaced rewrite does not duplicate its card", () => {
  const replacement = replaceWithVariant({ ...hook, variants: [variant] }, variant);
  const adopted = adoptVariantInBatch([replacement], variant);
  assert.equal(adopted.length, 1);
  assert.equal(adopted[0]?.id, variant.id);
  assert.equal(adopted[0]?.originalHook?.text, hook.text);
  assert.equal(adopted[0]?.adopted, true);
});


test("long saved outline notes are safely bounded for future generation briefs", () => {
  const frozen = freezeBrief({ ...brief, factConstraints: ["已确认事实".repeat(26)] });
  assert.equal(frozen.factConstraints?.[0]?.length, 120);
});
