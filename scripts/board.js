#!/usr/bin/env node
"use strict";

// Replace every line. Each line runs left to right, from the top of the board down.
const BOARDS = [
  [
    "06:12  PLATFORM 3 TO BATH SPA ON TIME",
    "06:28  PLATFORM 8 TO YORK     ON TIME",
    "06:41  PLATFORM 1 TO DOVER   DELAYED",
    "06:55  PLATFORM 5 TO CARDIFF ON TIME",
    "07:04  PLATFORM 2 TO BRIGHTON CALLING",
    "07:19  PLATFORM 7 TO NORWICH ON TIME",
    "07:33  PLATFORM 4 TO EXETER  DELAYED",
    "07:48  PLATFORM 9 TO OXFORD  ON TIME",
    "08:02  PLATFORM 6 TO READING CALLING",
    "08:15  PLATFORM 3 TO BRISTOL ON TIME",
    "08:27  PLATFORM 8 TO LONDON  ON TIME",
    "08:44  PLATFORM 1 TO PLYMOUTH DELAYED",
    "09:01  PLATFORM 5 TO SWANSEA ON TIME",
    "09:16  PLATFORM 2 TO CHESTER CALLING",
    "09:30  PLATFORM 7 TO LINCOLN ON TIME",
    "09:48  PLATFORM 4 TO TRURO   ON TIME",
  ],
  [
    "16:05  PLATFORM 2 TO BATH SPA DELAYED",
    "16:18  PLATFORM 6 TO YORK    CALLING",
    "16:32  PLATFORM 9 TO DOVER   ON TIME",
    "16:47  PLATFORM 1 TO CARDIFF DELAYED",
    "17:02  PLATFORM 4 TO BRIGHTON ON TIME",
    "17:15  PLATFORM 8 TO NORWICH CALLING",
    "17:29  PLATFORM 3 TO EXETER  ON TIME",
    "17:44  PLATFORM 7 TO OXFORD  DELAYED",
    "18:01  PLATFORM 5 TO READING ON TIME",
    "18:16  PLATFORM 2 TO BRISTOL CALLING",
    "18:30  PLATFORM 9 TO LONDON  ON TIME",
    "18:48  PLATFORM 1 TO PLYMOUTH ON TIME",
    "19:04  PLATFORM 6 TO SWANSEA DELAYED",
    "19:19  PLATFORM 3 TO CHESTER ON TIME",
    "19:35  PLATFORM 8 TO LINCOLN CALLING",
    "19:50  PLATFORM 4 TO TRURO   ON TIME",
  ],
];

const url = (process.env.FLAP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

function fit(text, columns) {
  return text.length > columns ? text.slice(0, columns) : text.padEnd(columns, " ");
}

async function main() {
  const current = await fetch(`${url}/api/board`).then((res) => {
    if (!res.ok) throw new Error(`board unavailable (${res.status})`);
    return res.json();
  });
  const currentTop = current.lines[0] || "";
  const board = BOARDS.find((lines) => fit(lines[0], current.columns) !== currentTop) || BOARDS[0];
  const lines = [];
  for (let r = 0; r < current.rows; r += 1) {
    lines.push(fit(board[r % board.length], current.columns));
  }
  const posted = await fetch(`${url}/api/lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines, colors: current.colors }),
  });
  if (!posted.ok) throw new Error(await posted.text());
  console.log(`${lines.length} lines`);
  for (const line of lines) console.log(line);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
