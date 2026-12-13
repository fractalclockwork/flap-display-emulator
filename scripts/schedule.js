#!/usr/bin/env node
"use strict";

// A day's departures. The board shows the next trains for the current
// minute, drops a train a minute after it should have left, and marks
// the last few minutes at the platform as calling.
const SERVICES = [
  { dest: "LONDON", platform: "8", every: 15, first: 5 * 60 + 57, until: 23 * 60 + 42, delay: 0 },
  { dest: "READING", platform: "6", every: 20, first: 6 * 60 + 2, until: 22 * 60 + 42, delay: 0 },
  { dest: "BATH SPA", platform: "3", every: 30, first: 6 * 60 + 12, until: 22 * 60 + 12, delay: 0 },
  { dest: "BRISTOL", platform: "3", every: 30, first: 6 * 60 + 15, until: 22 * 60 + 15, delay: 0 },
  { dest: "OXFORD", platform: "9", every: 30, first: 6 * 60 + 48, until: 22 * 60 + 18, delay: 0 },
  { dest: "BRIGHTON", platform: "2", every: 30, first: 7 * 60 + 4, until: 22 * 60 + 4, delay: 0 },
  { dest: "YORK", platform: "8", every: 60, first: 6 * 60 + 28, until: 21 * 60 + 28, delay: 0 },
  { dest: "DOVER", platform: "1", every: 60, first: 6 * 60 + 41, until: 21 * 60 + 41, delay: 8 },
  { dest: "CARDIFF", platform: "5", every: 60, first: 6 * 60 + 55, until: 21 * 60 + 55, delay: 0 },
  { dest: "NORWICH", platform: "7", every: 60, first: 7 * 60 + 19, until: 21 * 60 + 19, delay: 0 },
  { dest: "EXETER", platform: "4", every: 60, first: 7 * 60 + 33, until: 21 * 60 + 33, delay: 11 },
  { dest: "PLYMOUTH", platform: "1", every: 60, first: 7 * 60 + 44, until: 20 * 60 + 44, delay: 6 },
  { dest: "SWANSEA", platform: "5", every: 60, first: 8 * 60 + 1, until: 20 * 60 + 1, delay: 0 },
  { dest: "CHESTER", platform: "2", every: 60, first: 7 * 60 + 16, until: 20 * 60 + 16, delay: 0 },
  { dest: "LINCOLN", platform: "7", every: 60, first: 8 * 60 + 30, until: 20 * 60 + 30, delay: 0 },
  { dest: "TRURO", platform: "4", every: 120, first: 8 * 60 + 48, until: 19 * 60 + 48, delay: 0 },
];

const CALL_MINUTES = 4;
const GONE_MINUTES = 1;
const url = (process.env.FLAP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

function minuteOfDay(date) {
  return date.getHours() * 60 + date.getMinutes();
}

function clock(min) {
  const day = ((min % 1440) + 1440) % 1440;
  const hh = String(Math.floor(day / 60)).padStart(2, "0");
  const mm = String(day % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function departures(nowMin, count) {
  const trains = [];
  for (const service of SERVICES) {
    for (let day = 0; day < 2; day += 1) {
      const origin = day * 1440;
      for (let at = service.first; at <= service.until; at += service.every) {
        const expected = origin + at + service.delay;
        if (expected + GONE_MINUTES <= nowMin) continue;
        if (expected > nowMin + 18 * 60) continue;
        let status = "ON TIME";
        if (nowMin >= expected - CALL_MINUTES) status = "CALLING";
        else if (service.delay > 0) status = "DELAYED";
        trains.push({
          at: origin + at,
          expected,
          dest: service.dest,
          platform: service.platform,
          status,
        });
      }
    }
  }
  trains.sort((a, b) => a.expected - b.expected || a.dest.localeCompare(b.dest));
  return trains.slice(0, count);
}

function statusColor(status) {
  if (status === "CALLING") return "yellow";
  if (status === "DELAYED") return "red";
  return "green";
}

function render(trains, rows, columns) {
  const lines = [];
  const colors = [];
  for (let i = 0; i < rows; i += 1) {
    const train = trains[i];
    if (!train) {
      lines.push(" ".repeat(columns));
      colors.push("white");
      continue;
    }
    const dest = train.dest.padEnd(9, " ");
    const status = train.status.padEnd(7, " ");
    const text = `${clock(train.expected)}  PLATFORM ${train.platform} TO ${dest} ${status}`;
    lines.push(text.length > columns ? text.slice(0, columns) : text.padEnd(columns, " "));
    colors.push(statusColor(train.status));
  }
  return { lines, colors };
}

function sameBoard(a, b) {
  if (!a || a.lines.length !== b.lines.length) return false;
  for (let i = 0; i < a.lines.length; i += 1) {
    if (a.lines[i] !== b.lines[i] || a.colors[i] !== b.colors[i]) return false;
  }
  return true;
}

function changedRows(prev, next) {
  if (!prev) return next.lines.length;
  let n = 0;
  for (let i = 0; i < next.lines.length; i += 1) {
    if (prev.lines[i] !== next.lines[i] || prev.colors[i] !== next.colors[i]) n += 1;
  }
  return n;
}

async function postBoard(board) {
  const posted = await fetch(`${url}/api/lines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(board),
  });
  if (!posted.ok) throw new Error(await posted.text());
}

async function main() {
  const spec = await fetch(`${url}/api/board`).then((res) => {
    if (!res.ok) throw new Error(`board unavailable (${res.status})`);
    return res.json();
  });
  let shown = null;
  let waitUntil = 0;
  const once = process.argv.includes("--once");

  const tick = async () => {
    const now = new Date();
    const board = render(departures(minuteOfDay(now), spec.rows), spec.rows, spec.columns);
    if (sameBoard(shown, board)) return;
    const nowMs = Date.now();
    if (nowMs < waitUntil) return;
    const rows = changedRows(shown, board);
    await postBoard(board);
    shown = board;
    waitUntil = nowMs + (rows > 3 ? 45000 : 20000);
    const stamp = now.toTimeString().slice(0, 8);
    console.log(`${stamp}  ${rows} ${rows === 1 ? "line" : "lines"}`);
    for (let i = 0; i < board.lines.length; i += 1) {
      console.log(`${board.colors[i].padEnd(6, " ")} ${board.lines[i]}`);
    }
  };

  await tick();
  if (once) return;
  const timer = setInterval(() => {
    tick().catch((err) => console.error(err.message));
  }, 5000);
  const stop = () => {
    clearInterval(timer);
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
