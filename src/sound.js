"use strict";

const FIELDS = [
  { group: "Envelope", key: "attackMs", label: "Attack", unit: "ms", min: 0.05, max: 4, step: 0.01 },
  { group: "Envelope", key: "noiseDecayMs", label: "Slap decay", unit: "ms", min: 0.2, max: 24, step: 0.1 },
  { group: "Click", key: "click.durationMs", label: "Length", unit: "ms", min: 4, max: 80, step: 0.1 },
  { group: "Click", key: "click.decayMs", label: "Body decay", unit: "ms", min: 1, max: 40, step: 0.1 },
  { group: "Click", key: "click.toneHz", label: "Slap", unit: "Hz", min: 200, max: 6000, step: 1 },
  { group: "Click", key: "click.toneSpread", label: "Spread", unit: "Hz", min: 0, max: 2000, step: 1 },
  { group: "Click", key: "click.toneMix", label: "Body", unit: "", min: 0, max: 1, step: 0.01 },
  { group: "Clack", key: "clack.durationMs", label: "Length", unit: "ms", min: 4, max: 80, step: 0.1 },
  { group: "Clack", key: "clack.decayMs", label: "Body decay", unit: "ms", min: 1, max: 40, step: 0.1 },
  { group: "Clack", key: "clack.toneHz", label: "Slap", unit: "Hz", min: 200, max: 6000, step: 1 },
  { group: "Clack", key: "clack.toneSpread", label: "Spread", unit: "Hz", min: 0, max: 2000, step: 1 },
  { group: "Clack", key: "clack.toneMix", label: "Body", unit: "", min: 0, max: 1, step: 0.01 },
  { group: "Level", key: "normalLevel", label: "In flight", unit: "", min: 0, max: 1, step: 0.01 },
  { group: "Level", key: "landingLevel", label: "Landing", unit: "", min: 0, max: 1, step: 0.01 },
  { group: "Level", key: "clackChance", label: "Clack chance", unit: "", min: 0, max: 1, step: 0.01 },
  { group: "Level", key: "rateSpread", label: "Pitch wobble", unit: "", min: 0, max: 0.4, step: 0.01 },
  { group: "Level", key: "levelSpread", label: "Level wobble", unit: "", min: 0, max: 0.5, step: 0.01 },
];

// Matched to a single flap on the Hakodate airport board: a bright slap
// in the first few milliseconds, a short rattle, and a low module thump.
const DEFAULT_SOUND = {
  attackMs: 1.4,
  noiseDecayMs: 7,
  clackChance: 0.22,
  rateSpread: 0.06,
  levelSpread: 0.22,
  normalLevel: 0.32,
  landingLevel: 0.86,
  click: { durationMs: 34, decayMs: 16, toneHz: 3400, toneSpread: 700, toneMix: 0.3 },
  clack: { durationMs: 48, decayMs: 24, toneHz: 2100, toneSpread: 400, toneMix: 0.55 },
};

const PRESET_DEFS = [
  { id: "board", name: "Board" },
  {
    id: "tick",
    name: "Tick",
    patch: {
      attackMs: 0.6,
      noiseDecayMs: 3,
      clackChance: 0.18,
      normalLevel: 0.3,
      click: { durationMs: 14, decayMs: 6, toneHz: 4200, toneSpread: 500, toneMix: 0.12 },
      clack: { durationMs: 20, decayMs: 9, toneHz: 2800, toneSpread: 300, toneMix: 0.28 },
    },
  },
  {
    id: "knock",
    name: "Knock",
    patch: {
      attackMs: 1.6,
      noiseDecayMs: 9,
      clackChance: 0.45,
      normalLevel: 0.4,
      click: { durationMs: 42, decayMs: 20, toneHz: 2200, toneSpread: 400, toneMix: 0.62 },
      clack: { durationMs: 58, decayMs: 28, toneHz: 1400, toneSpread: 250, toneMix: 0.78 },
    },
  },
  {
    id: "soft",
    name: "Soft",
    patch: {
      attackMs: 2.4,
      noiseDecayMs: 11,
      clackChance: 0.2,
      levelSpread: 0.1,
      normalLevel: 0.22,
      landingLevel: 0.7,
      click: { durationMs: 30, decayMs: 18, toneHz: 2600, toneSpread: 300, toneMix: 0.36 },
      clack: { durationMs: 42, decayMs: 26, toneHz: 1700, toneSpread: 200, toneMix: 0.5 },
    },
  },
];

const AUDITIONS = new Set(["click", "clack", "landing", "row"]);

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function defaultSound() {
  return structuredClone(DEFAULT_SOUND);
}

function readPath(source, key) {
  const [head, tail] = key.split(".");
  if (!tail) return source[head];
  const child = source[head];
  if (!child || typeof child !== "object") return undefined;
  return child[tail];
}

function writePath(target, key, value) {
  const [head, tail] = key.split(".");
  if (!tail) {
    target[head] = value;
    return;
  }
  target[head][tail] = value;
}

function clampSound(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const sound = defaultSound();
  for (const field of FIELDS) {
    writePath(sound, field.key, clamp(readPath(source, field.key), field.min, field.max, readPath(sound, field.key)));
  }
  return sound;
}

function presetList() {
  return PRESET_DEFS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    sound: clampSound(preset.patch || {}),
  }));
}

module.exports = {
  AUDITIONS,
  FIELDS,
  clampSound,
  defaultSound,
  presetList,
};
