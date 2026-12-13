"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { AUDITIONS, FIELDS, clampSound, defaultSound, presetList } = require("./sound");

test("defaults survive a clamp", () => {
  assert.deepEqual(clampSound(defaultSound()), defaultSound());
});

test("missing and invalid fields fall back to the board envelope", () => {
  const sound = clampSound({ attackMs: "fast", click: { toneHz: 1800 } });
  const defaults = defaultSound();
  assert.equal(sound.attackMs, defaults.attackMs);
  assert.equal(sound.click.toneHz, 1800);
  assert.equal(sound.click.durationMs, defaults.click.durationMs);
  assert.equal(sound.clack.toneHz, defaults.clack.toneHz);
});

test("envelope values stay inside the desk range", () => {
  const sound = clampSound({
    attackMs: 40,
    landingLevel: -2,
    click: { durationMs: 0, toneHz: 9000 },
  });
  assert.equal(sound.attackMs, 4);
  assert.equal(sound.landingLevel, 0);
  assert.equal(sound.click.durationMs, 4);
  assert.equal(sound.click.toneHz, 6000);
});

test("presets are named options inside the same ranges", () => {
  const presets = presetList();
  assert.deepEqual(presets.map((preset) => preset.id), ["board", "tick", "knock", "soft"]);
  for (const preset of presets) {
    assert.deepEqual(clampSound(preset.sound), preset.sound);
  }
  assert.equal(FIELDS.length, 17);
  assert.equal(AUDITIONS.has("landing"), true);
  assert.equal(AUDITIONS.has("chord"), false);
});
