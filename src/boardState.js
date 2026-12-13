"use strict";

// Fixed flap order. A module only advances forward through this string.
// Blanks sit at uneven intervals so a card can clear without a full turn.
const ALPHABET = " ABCD EFGHI JKLMN OPQRS TUVW XYZ 01234 56789 .-:/ '";
const COLORS = ["white", "green", "yellow", "red"];

function bad(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function normalizeLine(text, columns) {
  if (typeof text !== "string") {
    throw bad("line must be a string");
  }
  let out = "";
  for (const ch of text) {
    if (out.length >= columns) break;
    const up = ch.toUpperCase();
    out += up.length === 1 && ALPHABET.includes(up) ? up : " ";
  }
  if (out.length < columns) {
    out += " ".repeat(columns - out.length);
  }
  return out;
}

function normalizeLines(input, rows, columns) {
  if (!Array.isArray(input)) {
    throw bad("lines must be an array");
  }
  if (input.length > rows) {
    throw bad("too many lines");
  }
  const lines = [];
  for (let i = 0; i < rows; i += 1) {
    const line = input[i] == null ? "" : input[i];
    lines.push(normalizeLine(line, columns));
  }
  return lines;
}

function normalizeColors(input, rows) {
  if (input == null) {
    return Array.from({ length: rows }, () => "white");
  }
  if (!Array.isArray(input)) {
    throw bad("colors must be an array");
  }
  if (input.length > rows) {
    throw bad("too many colors");
  }
  const colors = [];
  for (let i = 0; i < rows; i += 1) {
    const value = input[i];
    if (value == null || value === "") {
      colors.push("white");
      continue;
    }
    if (typeof value !== "string") {
      throw bad("color must be a string");
    }
    const name = value.toLowerCase();
    if (!COLORS.includes(name)) {
      throw bad("unknown color");
    }
    colors.push(name);
  }
  return colors;
}

module.exports = {
  ALPHABET,
  COLORS,
  normalizeLine,
  normalizeLines,
  normalizeColors,
};
