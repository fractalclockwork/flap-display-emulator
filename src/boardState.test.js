"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ALPHABET, normalizeColors, normalizeLines } = require("./boardState");

test("flap alphabet keeps one of each glyph and a blank within a few flaps", () => {
  assert.equal(ALPHABET, " ABCD EFGHI JKLMN OPQRS TUVW XYZ 01234 56789 .-:/ '");
  assert.equal(ALPHABET.replaceAll(" ", ""), "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-:/'");
  let gap = 0;
  let max = 0;
  for (const ch of ALPHABET + " ") {
    if (ch === " ") {
      max = Math.max(max, gap);
      gap = 0;
    } else {
      gap += 1;
    }
  }
  assert.equal(max, 5);
});

test("uppercases and pads short lines, and blanks missing rows", () => {
  assert.deepEqual(normalizeLines(["hi"], 2, 4), ["HI  ", "    "]);
});

test("truncates long lines", () => {
  assert.deepEqual(normalizeLines(["ABCDEFGHIJ"], 1, 4), ["ABCD"]);
});

test("replaces characters outside the flap alphabet with spaces", () => {
  assert.deepEqual(normalizeLines(["ab!c"], 1, 4), ["AB C"]);
});

test("keeps digits and flap punctuation", () => {
  assert.deepEqual(normalizeLines(["a1.-:/'"], 1, 8), ["A1.-:/' "]);
});

test("rejects too many lines", () => {
  assert.throws(() => normalizeLines(["A", "B", "C"], 2, 1), /too many lines/);
});

test("rejects a non-array and a non-string line", () => {
  assert.throws(() => normalizeLines("AB", 1, 2), /lines must be an array/);
  assert.throws(() => normalizeLines([1], 1, 1), /line must be a string/);
});

test("defaults missing colors to white and lowercases names", () => {
  assert.deepEqual(normalizeColors(null, 2), ["white", "white"]);
  assert.deepEqual(normalizeColors(["GREEN"], 3), ["green", "white", "white"]);
});

test("accepts only white, green, yellow, and red", () => {
  assert.deepEqual(normalizeColors(["white", "yellow", "red"], 3), ["white", "yellow", "red"]);
  assert.throws(() => normalizeColors(["blue"], 1), /unknown color/);
  assert.throws(() => normalizeColors(["white", "green", "red"], 2), /too many colors/);
  assert.throws(() => normalizeColors("green", 1), /colors must be an array/);
  assert.throws(() => normalizeColors([1], 1), /color must be a string/);
});
