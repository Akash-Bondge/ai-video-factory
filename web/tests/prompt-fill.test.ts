import assert from "node:assert/strict";
import { test } from "node:test";
import { describeCharacters, fillPrompt } from "../src/lib/prompt-fill.ts";

test("known variables are filled, empty and unknown ones are reported and kept", () => {
  const r = fillPrompt("{shot_size} of {characters} in {background}, {mood}", { shot_size: "Close-up", characters: "Asha", background: " " });
  assert.equal(r.text, "Close-up of Asha in {background}, {mood}");
  assert.deepEqual(r.empty, ["background"]);
  assert.deepEqual(r.unknown, ["mood"]);
});

test("variable names are case-insensitive and repeated variables are filled everywhere", () => {
  assert.equal(fillPrompt("{Style_Name} / {style_name}", { style_name: "Paper" }).text, "Paper / Paper");
});

test("characters are described for consistency", () => {
  assert.equal(
    describeCharacters([{ name: "Asha", physical_appearance: "tall, curly hair", clothing: "red raincoat", colour_details: "" }, { name: "Bo" }]),
    "Asha, tall, curly hair, wearing red raincoat; Bo",
  );
});
