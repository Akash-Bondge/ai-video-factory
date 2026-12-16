import assert from "node:assert/strict";
import { test } from "node:test";
import { type Block, diffLines, estimate, toLines, wordCount } from "../src/lib/script.ts";

test("wordCount handles spacing and empty text", () => {
  assert.equal(wordCount("  one two\nthree  "), 3);
  assert.equal(wordCount("   "), 0);
});

test("estimate counts only narration and dialogue, per scene", () => {
  const blocks: Block[] = [
    { type: "scene", text: "Opening" },
    { type: "narration", text: Array(150).fill("word").join(" ") },
    { type: "description", text: "Not spoken, should not count" },
    { type: "scene", text: "Second" },
    { type: "dialogue", text: Array(75).fill("hi").join(" "), character_id: null },
  ];
  const e = estimate(blocks, 150);
  assert.deepEqual(e.scenes.map((s) => [s.heading, s.words, s.seconds]), [["Opening", 150, 60], ["Second", 75, 30]]);
  assert.equal(e.totalSeconds, 91); // 60 + 30 + one pause between scenes
});

test("a speaking rate change scales the estimate", () => {
  const e = estimate([{ type: "scene", text: "A" }, { type: "narration", text: Array(100).fill("w").join(" ") }], 200);
  assert.equal(e.scenes[0].seconds, 30);
});

test("text before the first scene heading is reported", () => {
  const e = estimate([{ type: "narration", text: "orphan words here" }], 150);
  assert.equal(e.untitledWords, 3);
  assert.equal(e.scenes.length, 0);
});

test("toLines renders headings, dialogue speakers and descriptions", () => {
  const lines = toLines(
    [{ type: "scene", text: "Cliff" }, { type: "dialogue", text: "Hello", character_id: "c1" }, { type: "description", text: "Wind" }],
    { c1: "Asha" },
  );
  assert.deepEqual(lines, ["## Cliff", "Asha: Hello", "[Wind]"]);
});

test("diffLines marks added, removed and unchanged lines", () => {
  const d = diffLines(["a", "b", "c"], ["a", "c", "d"]);
  assert.deepEqual(d, [
    { kind: "same", text: "a" }, { kind: "removed", text: "b" }, { kind: "same", text: "c" }, { kind: "added", text: "d" },
  ]);
  assert.ok(diffLines([], []).length === 0);
});
