#!/usr/bin/env node
"use strict";

// Replace the top two lines. Each line runs from left to right.
const PAIRS = [
  [
    "19:40  PLATFORM 9 TO EXETER  DELAYED",
    "18:22  PLATFORM 2 TO BRISTOL CALLING",
  ],
  [
    "20:05  PLATFORM 6 TO READING ON TIME",
    "20:18  PLATFORM 1 TO OXFORD  ON TIME",
  ],
];

const url = (process.env.FLAP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

function fit(text, columns) {
  const raw = text.length > columns ? text.slice(0, columns) : text.padEnd(columns, " ");
  return raw;
}

async function main() {
  const current = await fetch(`${url}/api/board`).then((res) => {
    if (!res.ok) throw new Error(`board unavailable (${res.status})`);
    return res.json();
  });
  const now = current.lines[0] || "";
  const pair = PAIRS.find((lines) => fit(lines[0], current.columns) !== now) || PAIRS[0];
  const lines = current.lines.slice();
  lines[0] = fit(pair[0], current.columns);
  lines[1] = fit(pair[1], current.columns);
  const posted = await fetch(`${url}/api/lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines, colors: current.colors }),
  });
  if (!posted.ok) throw new Error(await posted.text());
  console.log(lines[0]);
  console.log(lines[1]);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
