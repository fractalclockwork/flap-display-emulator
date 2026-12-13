"use strict";

const PHRASE = "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG ";
const SPACE_COUNTS = [0, 1, 2, 3];

function foxText(rows, columns, spaces) {
  const total = rows * columns;
  let body = " ".repeat(spaces);
  while (body.length < total) body += PHRASE;
  return body.slice(0, total);
}

function foxLines(rows, columns, spaces) {
  const text = foxText(rows, columns, spaces);
  const lines = [];
  for (let r = 0; r < rows; r += 1) {
    lines.push(text.slice(r * columns, (r + 1) * columns));
  }
  return lines;
}

function spacesOnBoard(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const columns = lines[0].length;
  if (!lines.every((line) => line.length === columns)) return null;
  const text = lines.join("");
  for (const spaces of SPACE_COUNTS) {
    if (foxText(lines.length, columns, spaces) === text) return spaces;
  }
  return null;
}

function nextSpaceCount(last, random = Math.random) {
  const choices = SPACE_COUNTS.filter((n) => n !== last);
  const index = Math.floor(random() * choices.length);
  return choices[Math.min(index, choices.length - 1)];
}

module.exports = {
  PHRASE,
  SPACE_COUNTS,
  foxText,
  foxLines,
  spacesOnBoard,
  nextSpaceCount,
};
