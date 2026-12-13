#!/usr/bin/env node
"use strict";

// Turn the top-left and top-right modules through every flap together.
const url = (process.env.FLAP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

async function main() {
  const current = await fetch(`${url}/api/board`).then((res) => {
    if (!res.ok) throw new Error(`board unavailable (${res.status})`);
    return res.json();
  });
  const row = (current.lines[0] || "").padEnd(current.columns, " ");
  const left = current.alphabet.includes(row[0]) ? row[0] : current.alphabet[0];
  const rightCh = row[current.columns - 1];
  const right = current.alphabet.includes(rightCh) ? rightCh : current.alphabet[0];
  const posted = await fetch(`${url}/api/lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lines: current.lines, colors: current.colors, rotate: true }),
  });
  if (!posted.ok) throw new Error(await posted.text());
  console.log(`left ${JSON.stringify(left)} and right ${JSON.stringify(right)} through ${current.alphabet.length} flaps`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
