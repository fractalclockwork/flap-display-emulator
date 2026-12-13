"use strict";

const FLAP_FALL_MS = 80;
const FLAP_SETTLE_MS = 60;
// Lines run left to right, from the top of the board down.
// One line of motors is the current budget. The next line starts when a motor lands.
// One clock keeps the flap timing. Each fall starts its own click.
const SET_MS = 12;
const FLIP_LAG_MS = 160;
const REST_X = "-6deg";
// Advance widths of Liberation Sans Narrow Bold, in ems. Wider letters
// stop just inside the side rings; narrower ones scale out toward that width.
const GLYPH_ADVANCE = {
  " ": 0.228, A: 0.592, B: 0.592, C: 0.592, D: 0.592, E: 0.547, F: 0.501,
  G: 0.638, H: 0.592, I: 0.228, J: 0.456, K: 0.592, L: 0.501, M: 0.683,
  N: 0.592, O: 0.638, P: 0.547, Q: 0.638, R: 0.592, S: 0.547, T: 0.501,
  U: 0.592, V: 0.547, W: 0.774, X: 0.547, Y: 0.547, Z: 0.501,
  0: 0.456, 1: 0.456, 2: 0.456, 3: 0.456, 4: 0.456, 5: 0.456, 6: 0.456,
  7: 0.456, 8: 0.456, 9: 0.456, ".": 0.228, "-": 0.273, ":": 0.273,
  "/": 0.228, "'": 0.195,
};
const GLYPH_FONT = 0.96;
const GLYPH_MAX_WIDTH = 0.76;
const GLYPH_MAX_SCALE = 1.6;

function glyphScale(ch) {
  const advance = GLYPH_ADVANCE[ch] ?? 0.55;
  const natural = advance * GLYPH_FONT;
  if (natural <= 0) return 1;
  return Math.min(GLYPH_MAX_SCALE, GLYPH_MAX_WIDTH / natural);
}

function showGlyph(node, ch) {
  node.textContent = ch;
  node.style.setProperty("--sx", glyphScale(ch).toFixed(3));
}

let jobs = [];
let clockFrame = 0;

function armClock() {
  if (clockFrame) return;
  clockFrame = requestAnimationFrame(runClock);
}

function runClock(now) {
  clockFrame = 0;
  const pending = jobs;
  jobs = [];
  const due = [];
  for (let i = 0; i < pending.length; i += 1) {
    const job = pending[i];
    if (job.dead) continue;
    if (job.at <= now) due.push(job);
    else jobs.push(job);
  }
  // A full board spinning at once can deliver hundreds of flips in one
  // frame. Spread that pile so the cards keep their pace instead of stalling.
  const budget = 160;
  if (due.length > budget) {
    due.sort((a, b) => a.at - b.at);
    for (let i = budget; i < due.length; i += 1) jobs.push(due[i]);
    due.length = budget;
  }
  for (let i = 0; i < due.length; i += 1) due[i].fn();
  if (jobs.length) armClock();
}

function after(ms, fn) {
  const job = { at: performance.now() + ms, fn, dead: false };
  jobs.push(job);
  armClock();
  return job;
}

function cancelJob(job) {
  if (job) job.dead = true;
}

let flapAudio = null;
let boardColumns = 40;
let sound = null;
let soundKey = "";

const FALLBACK_SOUND = {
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

function currentSound() {
  return sound || FALLBACK_SOUND;
}

function applySound(next) {
  const key = JSON.stringify(next);
  if (key === soundKey) return;
  sound = next;
  soundKey = key;
  dropVoices();
}

function flapBus() {
  if (flapAudio) return flapAudio;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  flapAudio = { ctx };
  return flapAudio;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mix = Math.imul(state ^ (state >>> 15), 1 | state);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return (mix >>> 0) / 4294967296;
  };
}

function stepCount(alphabet, from, to) {
  const start = alphabet.indexOf(from);
  if (start < 0 || !alphabet.includes(to)) return 0;
  for (let n = 0; n < alphabet.length; n += 1) {
    if (alphabet[(start + n) % alphabet.length] === to) return n;
  }
  return 0;
}

function assignSticky(cells) {
  const rows = cells.length;
  const columns = rows ? cells[0].length : 0;
  const total = rows * columns;
  if (total === 0) return;
  const rand = seededRandom(0x51c4);
  const count = Math.min(total, 24 + Math.floor(rand() * 25));
  const order = new Array(total);
  for (let i = 0; i < total; i += 1) order[i] = i;
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(rand() * (total - i));
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  for (let i = 0; i < count; i += 1) {
    const index = order[i];
    const cell = cells[Math.floor(index / columns)][index % columns];
    cell.hang = 18 + rand() * 18;
  }
}

function panGains(column, columns) {
  const span = Math.max(1, columns - 1);
  const pan = (column / span) * 2 - 1;
  const angle = (pan + 1) * 0.25 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)];
}

function bandpass(rate, freq, q) {
  const w0 = (2 * Math.PI * freq) / rate;
  const alpha = Math.sin(w0) / (2 * q);
  const cos = Math.cos(w0);
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b2: -alpha / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
    x1: 0,
    x2: 0,
    y1: 0,
    y2: 0,
    process(x) {
      const y = this.b0 * x + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
      this.x2 = this.x1;
      this.x1 = x;
      this.y2 = this.y1;
      this.y1 = y;
      return y;
    },
  };
}

function strike(bus, voice) {
  const spec = currentSound();
  const rate = bus.ctx.sampleRate;
  const samples = Math.max(8, Math.floor(rate * voice.durationMs / 1000));
  const buffer = bus.ctx.createBuffer(1, samples, rate);
  const data = buffer.getChannelData(0);
  const attack = Math.min(samples - 1, Math.max(1, Math.floor(rate * spec.attackMs / 1000)));
  const slapDecay = Math.max(1, rate * spec.noiseDecayMs / 1000);
  const bodyDecay = Math.max(1, rate * voice.decayMs / 1000);
  const bodyHz = Math.min(700, Math.max(140, voice.toneHz * 0.13));
  const slap = bandpass(rate, voice.toneHz, 0.75);
  const body = bandpass(rate, bodyHz, 0.8);
  const bounceAt = Math.floor(samples * 0.36);
  const rattleAt = Math.floor(samples * 0.64);
  const bounce = 0.32 + Math.random() * 0.2;
  const rattle = 0.16 + Math.random() * 0.12;
  const bodyGain = 0.22 + voice.toneMix * 1.15;
  let peak = 0;
  for (let i = 0; i < samples; i += 1) {
    const rise = Math.min(1, (i + 1) / attack);
    let slapEnv = rise * Math.exp(-i / slapDecay);
    if (i >= bounceAt) slapEnv += bounce * Math.exp(-(i - bounceAt) / (slapDecay * 0.65));
    if (i >= rattleAt) slapEnv += rattle * Math.exp(-(i - rattleAt) / (slapDecay * 0.8));
    const slapSample = slap.process(Math.random() * 2 - 1) * slapEnv;
    const bodySample = body.process(Math.random() * 2 - 1) * rise * Math.exp(-i / bodyDecay);
    data[i] = slapSample + bodySample * bodyGain;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  if (peak > 0) {
    for (let i = 0; i < samples; i += 1) data[i] /= peak;
  }
  return buffer;
}

function fillPool(bus, spec) {
  const pool = [];
  const span = 7;
  for (let i = 0; i < 8; i += 1) {
    pool.push(strike(bus, {
      durationMs: spec.durationMs,
      decayMs: spec.decayMs,
      toneHz: spec.toneHz + (spec.toneSpread * i) / span,
      toneMix: spec.toneMix,
    }));
  }
  return pool;
}

function dropVoices() {
  const bus = flapAudio;
  if (!bus) return;
  bus.soundKey = "";
  bus.clicks = null;
  bus.clacks = null;
  if (!bus.outs) return;
  for (const out of bus.outs.values()) {
    out.left.disconnect();
    out.right.disconnect();
    out.merger.disconnect();
  }
  bus.outs.clear();
}

function voicePools(bus) {
  const spec = currentSound();
  const key = JSON.stringify(spec);
  if (bus.soundKey === key && bus.clicks) return bus;
  dropVoices();
  bus.soundKey = key;
  bus.clicks = fillPool(bus, spec.click);
  bus.clacks = fillPool(bus, spec.clack);
  return bus;
}

let flapsFalling = 0;

function crowdNode(bus) {
  if (bus.crowdGain) return bus.crowdGain;
  const gain = bus.ctx.createGain();
  gain.gain.value = 1;
  const comp = bus.ctx.createDynamicsCompressor();
  comp.threshold.value = -6;
  comp.knee.value = 6;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.004;
  comp.release.value = 0.12;
  gain.connect(comp);
  comp.connect(bus.ctx.destination);
  bus.crowdGain = gain;
  return gain;
}

let crowdFrame = 0;

function setCrowdLevel() {
  if (crowdFrame) return;
  crowdFrame = requestAnimationFrame(() => {
    crowdFrame = 0;
    const bus = flapBus();
    if (!bus) return;
    const gain = crowdNode(bus);
    const level = Math.min(4, Math.sqrt(Math.max(1, flapsFalling)));
    gain.gain.setTargetAtTime(level, bus.ctx.currentTime, 0.02);
  });
}

function trackFall() {
  flapsFalling += 1;
  setCrowdLevel();
  after(FLAP_FALL_MS, () => {
    flapsFalling = Math.max(0, flapsFalling - 1);
    setCrowdLevel();
  });
}

function tickOutput(column, columns, loud, level) {
  const bus = flapBus();
  if (!bus.outs) bus.outs = new Map();
  const key = `${loud ? "L" : "n"}:${level}:${columns}:${column}`;
  const existing = bus.outs.get(key);
  if (existing) return existing;
  const [gainL, gainR] = panGains(column, columns);
  const left = bus.ctx.createGain();
  const right = bus.ctx.createGain();
  const merger = bus.ctx.createChannelMerger(2);
  left.gain.value = gainL * level;
  right.gain.value = gainR * level;
  left.connect(merger, 0, 0);
  right.connect(merger, 0, 1);
  merger.connect(loud ? bus.ctx.destination : crowdNode(bus));
  const trims = [];
  const spread = currentSound().levelSpread;
  const steps = loud ? [1] : [1, 1 - spread * 0.35, 1 - spread * 0.7, Math.max(0.5, 1 - spread)];
  for (let i = 0; i < steps.length; i += 1) {
    const trim = bus.ctx.createGain();
    trim.gain.value = steps[i];
    trim.connect(left);
    trim.connect(right);
    trims.push(trim);
  }
  const out = { left, right, merger, trims };
  bus.outs.set(key, out);
  return out;
}

function playTick(column, columns, loud, voice) {
  const bus = flapBus();
  if (!bus) return;
  const spec = currentSound();
  if (bus.ctx.state === "suspended") bus.ctx.resume();
  trackFall();
  const voices = voicePools(bus);
  const useClack = voice === "clack" || (voice !== "click" && (loud || Math.random() < spec.clackChance));
  const pool = useClack ? voices.clacks : voices.clicks;
  const out = tickOutput(column, columns, loud, loud ? spec.landingLevel : spec.normalLevel);
  const src = bus.ctx.createBufferSource();
  src.buffer = pool[Math.floor(Math.random() * pool.length)];
  src.playbackRate.value = 1 - spec.rateSpread / 2 + Math.random() * spec.rateSpread;
  src.connect(out.trims[Math.floor(Math.random() * out.trims.length)]);
  src.onended = () => src.disconnect();
  src.start();
}

function playAudition(kind) {
  const columns = Math.max(2, boardColumns);
  if (kind === "row") {
    const count = Math.min(columns, 16);
    for (let i = 0; i < count; i += 1) {
      const column = Math.round((i * (columns - 1)) / Math.max(1, count - 1));
      after(i * 48, () => playTick(column, columns, false));
    }
    return;
  }
  const voice = kind === "click" ? "click" : "clack";
  playTick(Math.floor((columns - 1) / 2), columns, kind === "landing", voice);
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

class FlapCell {
  constructor(alphabet) {
    this.alphabet = alphabet;
    this.current = alphabet[0];
    this.index = 0;
    this.aim = 0;
    this.queue = [];
    this.busy = false;
    this.generation = 0;
    this.timer = 0;
    this.hang = 0;

    this.el = el("div", "cell");
    const card = el("div", "card");
    const top = el("div", "half top");
    const bottom = el("div", "half bottom");
    this.staticTop = el("span", "glyph");
    this.staticBottom = el("span", "glyph");
    this.flapTop = el("div", "flap flap-top");
    this.flapBottom = el("div", "flap flap-bottom");
    this.flapTopGlyph = el("span", "glyph");
    this.flapBottomGlyph = el("span", "glyph");

    top.append(this.staticTop);
    bottom.append(this.staticBottom);
    this.flapTop.append(this.flapTopGlyph);
    this.flapBottom.append(this.flapBottomGlyph);
    card.append(top, bottom, this.flapTop, this.flapBottom, el("div", "hinge"));
    this.el.append(card, el("div", "ring ring-left"), el("div", "ring ring-right"));
    this.setColor("white");
    this.paintIdle(this.current);
  }

  setColor(color) {
    const name = color || "white";
    this.color = name;
    for (const node of [this.staticTop, this.staticBottom, this.flapTopGlyph, this.flapBottomGlyph]) {
      node.className = `glyph ${name}`;
    }
    this.el.dataset.color = name;
  }

  forward(fromIndex, ch) {
    const size = this.alphabet.length;
    for (let n = 0; n < size; n += 1) {
      const i = (fromIndex + n) % size;
      if (this.alphabet[i] === ch) return i;
    }
    return fromIndex;
  }

  pathFromIndex(fromIndex, toIndex) {
    const path = [];
    let i = fromIndex;
    while (i !== toIndex) {
      i = (i + 1) % this.alphabet.length;
      path.push(this.alphabet[i]);
    }
    return path;
  }

  go(ch, delay, color, onDone) {
    this.setColor(color);
    const end = this.forward(this.aim, ch);
    if (end !== this.aim) {
      this.queue.push(...this.pathFromIndex(this.aim, end));
      this.aim = end;
    }
    if (this.busy) return;
    if (this.queue.length === 0) {
      if (onDone) onDone();
      return;
    }
    this.onDone = onDone || null;
    this.busy = true;
    const gen = this.generation;
    const start = () => {
      if (gen !== this.generation) return;
      this.run(gen);
    };
    if (delay > 0) this.timer = after(delay, start);
    else start();
  }

  finishMotor() {
    this.busy = false;
    const done = this.onDone;
    this.onDone = null;
    if (done) done();
  }

  spin() {
    const path = [];
    let i = this.aim;
    for (let n = 0; n < this.alphabet.length; n += 1) {
      i = (i + 1) % this.alphabet.length;
      path.push(this.alphabet[i]);
    }
    this.aim = i;
    this.queue.push(...path);
    if (this.busy) return;
    this.busy = true;
    const gen = this.generation;
    const startRun = () => {
      if (gen !== this.generation) return;
      this.run(gen);
    };
    this.timer = after(FLIP_LAG_MS, startRun);
  }

  snap(ch, color) {
    this.setColor(color);
    this.generation += 1;
    cancelJob(this.timer);
    this.queue = [];
    this.current = ch;
    this.index = this.forward(0, ch);
    this.aim = this.index;
    this.paintIdle(ch);
    this.finishMotor();
  }

  run(gen) {
    const step = () => {
      if (gen !== this.generation || this.queue.length === 0) {
        if (gen === this.generation) this.finishMotor();
        return;
      }
      const next = this.queue.shift();
      this.flipVisual(next, gen, () => {
        if (gen !== this.generation) return;
        this.current = next;
        this.index = (this.index + 1) % this.alphabet.length;
        this.paintIdle(next);
        step();
      });
    };
    step();
  }

  flipVisual(next, gen, done) {
    showGlyph(this.staticTop, next);
    showGlyph(this.staticBottom, this.current);
    showGlyph(this.flapTopGlyph, this.current);
    showGlyph(this.flapBottomGlyph, next);
    const phase = this.phase ? "a" : "b";
    this.phase = !this.phase;
    this.flapBottom.classList.remove("is-live", "is-settle-a", "is-settle-b");
    this.flapTop.classList.remove("is-fall-a", "is-fall-b");
    const landing = (this.hang || 0) > 0 && this.queue.length === 0;
    const release = () => {
      if (gen !== this.generation) {
        done();
        return;
      }
      playTick(this.column, this.columns, landing);
      this.flapTop.style.transform = "";
      this.flapTop.classList.remove("is-live", "is-fall-a", "is-fall-b");
      this.flapTop.classList.add("is-live", `is-fall-${phase}`);
      this.fall(gen, phase, done);
    };
    if (landing) {
      this.flapTop.style.transform = "rotateX(0deg)";
      this.flapTop.classList.add("is-live");
      after(this.hang, release);
    } else release();
  }

  fall(gen, phase, done) {
    after(FLAP_FALL_MS, () => {
      if (gen !== this.generation) {
        done();
        return;
      }
      this.flapTop.classList.remove("is-live", "is-fall-a", "is-fall-b");
      this.flapBottom.classList.remove("is-settle-a", "is-settle-b");
      this.flapBottom.classList.add("is-live", `is-settle-${phase}`);
      after(FLAP_SETTLE_MS, () => done());
    });
  }

  paintIdle(ch) {
    showGlyph(this.staticTop, ch);
    showGlyph(this.staticBottom, ch);
    this.flapTop.classList.remove("is-live", "is-fall-a", "is-fall-b");
    this.flapBottom.classList.remove("is-live", "is-settle-a", "is-settle-b");
    this.flapTop.style.transform = "";
    this.flapBottom.style.transform = "";
    this.el.dataset.char = ch;
  }
}

function linesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function targetChar(cell, line, column) {
  return column < line.length ? line[column] : cell.alphabet[0];
}

function shownChar(cell) {
  return cell.queue.length ? cell.queue[cell.queue.length - 1] : cell.current;
}

const motors = {
  active: 0,
  pending: [],
  timer: 0,
  arm: false,
  budget: 1,
};

function releaseMotor() {
  motors.active = Math.max(0, motors.active - 1);
  feedMotors();
}

function feedMotors() {
  if (motors.arm) return;
  const launch = () => {
    motors.arm = false;
    while (motors.pending.length && !motors.pending[0].alive) motors.pending.shift();
    if (!motors.pending.length || motors.active >= motors.budget) return;
    const job = motors.pending.shift();
    motors.active += 1;
    job.cell.go(job.ch, 0, job.color, releaseMotor);
    if (motors.pending.length && motors.active < motors.budget) {
      motors.arm = true;
      motors.timer = after(SET_MS, launch);
    }
  };
  motors.arm = true;
  motors.timer = after(0, launch);
}

function setMotorPlan(jobs, budget) {
  for (let i = 0; i < motors.pending.length; i += 1) motors.pending[i].alive = false;
  motors.pending = jobs;
  motors.budget = Math.max(1, budget);
  cancelJob(motors.timer);
  motors.arm = false;
  if (motors.active === 0) motors.timer = after(FLIP_LAG_MS, () => feedMotors());
  else feedMotors();
}

function applyBoard(cells, lines, colors, animate) {
  if (!animate) {
    for (let i = 0; i < motors.pending.length; i += 1) motors.pending[i].alive = false;
    motors.pending = [];
    cancelJob(motors.timer);
    motors.arm = false;
  }
  const waiting = [];
  for (let r = 0; r < cells.length; r += 1) {
    const line = lines[r] || "";
    const color = colors[r] || "white";
    for (let c = 0; c < cells[r].length; c += 1) {
      const cell = cells[r][c];
      const ch = targetChar(cell, line, c);
      if (!animate) {
        cell.snap(ch, color);
        continue;
      }
      cell.setColor(color);
      if (shownChar(cell) === ch) continue;
      if (cell.busy) cell.go(ch, 0, color);
      else waiting.push({ cell, ch, color, alive: true });
    }
  }
  if (animate) setMotorPlan(waiting, cells.length ? cells[0].length : 1);
}

function build(spec) {
  const board = document.getElementById("board");
  board.style.setProperty("--cols", String(spec.columns));
  board.style.setProperty("--rows", String(spec.rows));
  board.replaceChildren();
  const cells = [];
  const frag = document.createDocumentFragment();
  for (let r = 0; r < spec.rows; r += 1) {
    const row = [];
    for (let c = 0; c < spec.columns; c += 1) {
      const cell = new FlapCell(spec.alphabet);
      cell.row = r;
      cell.column = c;
      cell.columns = spec.columns;
      cell.voice = r * spec.columns + (spec.columns - 1 - c);
      row.push(cell);
      frag.append(cell.el);
    }
    cells.push(row);
  }
  assignSticky(cells);
  board.append(frag);
  return cells;
}

async function main() {
  const [res, soundRes] = await Promise.all([fetch("/api/board"), fetch("/api/sound")]);
  if (!res.ok) throw new Error("board unavailable");
  const spec = await res.json();
  const soundData = soundRes.ok ? await soundRes.json() : null;
  boardColumns = spec.columns;
  const cells = build(spec);
  const specColors = Array.isArray(spec.colors) ? spec.colors : [];
  applyBoard(cells, spec.lines, specColors, false);

  let currentLines = spec.lines.slice();
  let currentColors = specColors.slice();
  let primed = false;
  let soundEpoch = 0;
  const events = new EventSource("/api/events");
  events.addEventListener("sound", (event) => {
    soundEpoch += 1;
    applySound(JSON.parse(event.data));
  });
  events.addEventListener("audition", (event) => {
    const data = JSON.parse(event.data);
    playAudition(data.kind);
  });
  if (soundEpoch === 0 && soundData && soundData.sound) applySound(soundData.sound);
  events.addEventListener("board", (event) => {
    const data = JSON.parse(event.data);
    if (
      data.rows !== spec.rows ||
      data.columns !== spec.columns ||
      data.alphabet !== spec.alphabet ||
      !Array.isArray(data.lines) ||
      !Array.isArray(data.colors)
    ) {
      location.reload();
      return;
    }
    const first = !primed;
    primed = true;
    if (first && linesEqual(data.lines, currentLines) && linesEqual(data.colors, currentColors) && !data.rotate) return;
    if (data.rotate) {
      const row = cells[0];
      row[0].spin();
      row[row.length - 1].spin();
    }
    applyBoard(cells, data.lines, data.colors, true);
    currentLines = data.lines.slice();
    currentColors = data.colors.slice();
  });
}

document.addEventListener("contextmenu", (event) => event.preventDefault());
main().catch((err) => {
  document.body.textContent = err.message;
});
