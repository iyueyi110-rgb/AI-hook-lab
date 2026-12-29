import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAndRankHooks } from "./pipeline.ts";
import type { HookResult } from "../types.ts";

const hook = (id: string, text: string, overallScore?: number): HookResult => ({
  id, text, style: "测试", reasoning: "引用实际词句说明这个开头如何对应主题。", overallScore,
  scores: { impact: 8, platformFit: 8, actionability: 8, shareability: 8 },
});

test("shared pipeline flags duplicate punctuation and exact length, ranks safely and preserves positions", () => {
  const ranked = normalizeAndRankHooks([
    hook("a", "ABC，测试", 10),
    hook("b", "ABC测试", 10),
    hook("c", "这是一个超过十个字的开头内容", 9),
    hook("d", "明确的主题问题", 8),
    hook("e", "另一种主题切入", undefined),
  ], 10);
  assert.equal(ranked[0].id, "a");
  assert.equal(ranked[1].id, "d");
  assert.ok(ranked.findIndex((item) => item.id === "b") > ranked.findIndex((item) => item.id === "e"));
  assert.equal(ranked.find((item) => item.id === "b")?.badcaseTags?.includes("duplicate_text"), true);
  assert.equal(ranked.find((item) => item.id === "c")?.badcaseTags?.includes("too_long"), true);
  assert.equal(ranked.find((item) => item.id === "e")?.overallScore, undefined);
  assert.equal(ranked.find((item) => item.id === "d")?.generatedPosition, 4);
});
