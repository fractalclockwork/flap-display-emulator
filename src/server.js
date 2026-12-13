"use strict";

const fs = require("fs");
const http = require("http");
const path = require("path");
const { ALPHABET, normalizeColors, normalizeLines } = require("./boardState");
const { AUDITIONS, FIELDS, clampSound, defaultSound, presetList } = require("./sound");

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const FILES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/board.css": "board.css",
  "/board.js": "board.js",
  "/sound.html": "sound.html",
  "/sound.css": "sound.css",
  "/sound.js": "sound.js",
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!/^[1-9][0-9]*$/.test(raw)) {
    console.error(`${name} must be a positive integer`);
    process.exit(1);
  }
  return Number(raw);
}

const ROWS = positiveInt("FLAP_ROWS", 16);
const COLUMNS = positiveInt("FLAP_COLS", 40);
const PORT = positiveInt("PORT", 8787);
const HOST = "127.0.0.1";

let lines = normalizeLines([], ROWS, COLUMNS);
let colors = normalizeColors(null, ROWS);
let sound = defaultSound();
const clients = new Set();
const boards = new Set();

function boardPayload() {
  return {
    rows: ROWS,
    columns: COLUMNS,
    alphabet: ALPHABET,
    lines,
    colors,
  };
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
  });
  res.end(data);
}

function writeBoardEvent(res, extra) {
  const payload = boardPayload();
  if (extra) Object.assign(payload, extra);
  res.write(`event: board\ndata: ${JSON.stringify(payload)}\n\n`);
}

function broadcast(extra) {
  const dead = [];
  for (const client of clients) {
    try {
      writeBoardEvent(client, extra);
    } catch {
      dead.push(client);
    }
  }
  for (const client of dead) {
    clients.delete(client);
    boards.delete(client);
  }
}

function soundPayload() {
  return {
    sound,
    fields: FIELDS,
    presets: presetList(),
    listeners: boards.size,
  };
}

function broadcastRaw(event, payload) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  const dead = [];
  for (const client of clients) {
    try {
      client.write(data);
    } catch {
      dead.push(client);
    }
  }
  for (const client of dead) {
    clients.delete(client);
    boards.delete(client);
  }
}

function readBody(req, limit = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on("data", (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(Object.assign(new Error("body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!failed) resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      if (!failed) {
        failed = true;
        reject(err);
      }
    });
  });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${HOST}`);

  if (req.method === "GET" && url.pathname === "/api/board") {
    sendJson(res, 200, boardPayload());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/lines") {
    const raw = await readBody(req);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid json" });
      return;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      sendJson(res, 400, { error: "lines must be an array" });
      return;
    }
    let nextLines;
    let nextColors;
    try {
      nextLines = normalizeLines(body.lines, ROWS, COLUMNS);
      nextColors = normalizeColors(body.colors, ROWS);
    } catch (err) {
      sendJson(res, err.status || 400, { error: err.message });
      return;
    }
    lines = nextLines;
    colors = nextColors;
    broadcast(body.rotate === true ? { rotate: true } : undefined);
    sendJson(res, 200, boardPayload());
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/sound") {
    sendJson(res, 200, soundPayload());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/sound") {
    const raw = await readBody(req);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid json" });
      return;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      sendJson(res, 400, { error: "sound must be an object" });
      return;
    }
    sound = body.reset === true ? defaultSound() : clampSound(body);
    broadcastRaw("sound", sound);
    sendJson(res, 200, soundPayload());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/audition") {
    const raw = await readBody(req);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid json" });
      return;
    }
    const kind = body && body.kind;
    if (!AUDITIONS.has(kind)) {
      sendJson(res, 400, { error: "unknown audition" });
      return;
    }
    broadcastRaw("audition", { kind });
    sendJson(res, 200, { kind, listeners: boards.size });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    writeBoardEvent(res);
    res.write(`event: sound\ndata: ${JSON.stringify(sound)}\n\n`);
    clients.add(res);
    if (url.searchParams.get("role") !== "panel") boards.add(res);
    req.on("close", () => {
      clients.delete(res);
      boards.delete(res);
    });
    return;
  }

  if (req.method === "GET" && Object.prototype.hasOwnProperty.call(FILES, url.pathname)) {
    const name = FILES[url.pathname];
    const file = path.join(PUBLIC_DIR, name);
    const data = await fs.promises.readFile(file);
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(name)],
      "Cache-Control": "no-store",
    });
    res.end(data);
    return;
  }

  sendJson(res, 404, { error: "not found" });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err);
    if (res.headersSent) return;
    const status = err.status || 500;
    sendJson(res, status, { error: status === 413 ? "body too large" : "internal error" });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`flap board on http://${HOST}:${PORT}`);
});
