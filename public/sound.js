"use strict";

const TRY = [
  { kind: "click", label: "Click" },
  { kind: "clack", label: "Clack" },
  { kind: "landing", label: "Landing", className: "landing" },
  { kind: "row", label: "A row" },
];

const link = document.querySelector("#link");
const tryRow = document.querySelector("#try");
const presetRow = document.querySelector("#presets");
const desk = document.querySelector("#desk");

let fields = [];
let presets = [];
let sound = null;
let dragging = false;
let chosen = "board";
let pushChain = Promise.resolve();

function readPath(source, key) {
  const [head, tail] = key.split(".");
  if (!tail) return source[head];
  return source[head][tail];
}

function writePath(target, key, value) {
  const [head, tail] = key.split(".");
  if (!tail) target[head] = value;
  else target[head][tail] = value;
}

function formatValue(field, value) {
  if (field.unit === "Hz" || field.step >= 1) return String(Math.round(value));
  return Number(value).toFixed(field.step < 0.1 ? 2 : 1);
}

function render() {
  desk.replaceChildren();
  const groups = [];
  for (const field of fields) {
    let group = groups.find((item) => item.name === field.group);
    if (!group) {
      group = { name: field.group, fields: [] };
      groups.push(group);
    }
    group.fields.push(field);
  }
  for (const group of groups) {
    const section = document.createElement("section");
    if (group.name === "Level") section.className = "wide";
    const heading = document.createElement("h2");
    heading.textContent = group.name;
    const controls = document.createElement("div");
    controls.className = "controls";
    section.append(heading, controls);
    for (const field of group.fields) {
      const id = `f-${field.key.replace(".", "-")}`;
      const label = document.createElement("label");
      label.className = "control";
      label.htmlFor = id;
      const name = document.createElement("span");
      name.textContent = field.unit ? `${field.label} (${field.unit})` : field.label;
      const value = document.createElement("b");
      value.dataset.for = field.key;
      const input = document.createElement("input");
      input.id = id;
      input.type = "range";
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
      input.dataset.key = field.key;
      input.value = String(readPath(sound, field.key));
      value.textContent = formatValue(field, readPath(sound, field.key));
      input.addEventListener("pointerdown", () => {
        dragging = true;
      });
      input.addEventListener("pointerup", () => {
        dragging = false;
      });
      input.addEventListener("input", () => {
        const next = Number(input.value);
        writePath(sound, field.key, next);
        value.textContent = formatValue(field, next);
        chosen = "";
        markPreset();
        queuePush();
      });
      label.append(name, value, input);
      controls.append(label);
    }
    desk.append(section);
  }
}

function paintSound(next) {
  sound = structuredClone(next);
  for (const field of fields) {
    const input = desk.querySelector(`[data-key="${field.key}"]`);
    const value = desk.querySelector(`[data-for="${field.key}"]`);
    if (!input || !value) continue;
    const number = readPath(sound, field.key);
    input.value = String(number);
    value.textContent = formatValue(field, number);
  }
}

function markPreset() {
  for (const button of presetRow.querySelectorAll("button")) {
    button.classList.toggle("on", button.dataset.id === chosen);
  }
}

function queuePush() {
  pushChain = pushChain.then(pushSound).catch(() => {});
  return pushChain;
}

async function pushSound() {
  const body = structuredClone(sound);
  const res = await fetch("/api/sound", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("sound was not saved");
  const payload = await res.json();
  link.dataset.live = payload.listeners > 0 ? "yes" : "no";
  link.textContent = payload.listeners > 0 ? "Board is listening" : "Board is not connected";
  if (!dragging) paintSound(payload.sound);
}

async function audition(kind) {
  await queuePush();
  const res = await fetch("/api/audition", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
  });
  if (!res.ok) throw new Error("audition failed");
}

function bindTry() {
  for (const item of TRY) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.label;
    if (item.className) button.className = item.className;
    button.addEventListener("click", () => {
      audition(item.kind).catch((err) => {
        link.textContent = err.message;
      });
    });
    tryRow.append(button);
  }
}

function bindPresets() {
  for (const preset of presets) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = preset.id;
    button.textContent = preset.name;
    button.addEventListener("click", () => {
      chosen = preset.id;
      paintSound(preset.sound);
      markPreset();
      queuePush();
    });
    presetRow.append(button);
  }
  markPreset();
}

async function main() {
  const res = await fetch("/api/sound");
  if (!res.ok) throw new Error("sound desk unavailable");
  const payload = await res.json();
  fields = payload.fields;
  presets = payload.presets;
  sound = structuredClone(payload.sound);
  bindTry();
  bindPresets();
  render();
  link.dataset.live = payload.listeners > 0 ? "yes" : "no";
  link.textContent = payload.listeners > 0 ? "Board is listening" : "Board is not connected";
  setInterval(() => {
    fetch("/api/sound")
      .then((status) => status.json())
      .then((update) => {
        link.dataset.live = update.listeners > 0 ? "yes" : "no";
        link.textContent = update.listeners > 0 ? "Board is listening" : "Board is not connected";
      })
      .catch(() => {});
  }, 2000);

  const events = new EventSource("/api/events?role=panel");
  events.addEventListener("sound", (event) => {
    if (dragging) return;
    const next = JSON.parse(event.data);
    if (JSON.stringify(next) === JSON.stringify(sound)) return;
    chosen = "";
    paintSound(next);
    markPreset();
  });
}

main().catch((err) => {
  link.dataset.live = "no";
  link.textContent = err.message;
});
