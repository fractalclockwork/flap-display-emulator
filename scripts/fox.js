#!/usr/bin/env node
"use strict";

const { foxLines, nextSpaceCount, spacesOnBoard } = require("../src/fox");

const url = (process.env.FLAP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

async function main() {
  const current = await fetch(`${url}/api/board`).then((res) => {
    if (!res.ok) throw new Error(`board unavailable (${res.status})`);
    return res.json();
  });
  const last = spacesOnBoard(current.lines);
  const spaces = nextSpaceCount(last);
  const lines = foxLines(current.rows, current.columns, spaces);
  const posted = await fetch(`${url}/api/lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines }),
  });
  if (!posted.ok) {
    throw new Error(await posted.text());
  }
  console.log(`spaces ${last == null ? "none" : last} -> ${spaces}`);
  for (const line of lines) console.log(line);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
