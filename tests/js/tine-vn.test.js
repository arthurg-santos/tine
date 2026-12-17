"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const TINE = require("../../templates/default/tine/tine-vn.js");

// ------------------------------------------------------------- fake DOM
class StubElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.style = {};
    this.attributes = {};
    this._text = "";
    this._classes = new Set();
    this._listeners = {};
    const self = this;
    this.classList = {
      add(c) { self._classes.add(c); },
      remove(c) { self._classes.delete(c); },
      contains(c) { return self._classes.has(c); },
    };
  }
  get firstChild() { return this.children[0] || null; }
  appendChild(child) { this.children.push(child); return child; }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    return child;
  }
  addEventListener(type, fn) {
    (this._listeners[type] ||= []).push(fn);
  }
  click() {
    (this._listeners.click || []).forEach((fn) => fn());
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  get className() { return [...this._classes].join(" "); }
  set className(value) {
    this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  get textContent() { return this._text; }
  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }
}

const DEFAULT_IDS = [
  "#tine-stage", "#tine-background", "#tine-characters", "#tine-dialogue",
  "#tine-speaker", "#tine-text", "#tine-choices", "#tine-ending",
];

function installDom(ids) {
  const registry = new Map();
  for (const id of ids || DEFAULT_IDS) registry.set(id, new StubElement("div"));
  global.document = {
    querySelector(sel) { return registry.get(sel) || null; },
    createElement(tag) { return new StubElement(tag); },
  };
  return registry;
}

function audioFactoryLog() {
  const created = [];
  const factory = (src) => {
    const audio = {
      src, volume: 1, loop: false, played: false, paused: true,
      play() { this.played = true; this.paused = false; return Promise.resolve(); },
      pause() { this.paused = true; },
    };
    created.push(audio);
    return audio;
  };
  return { created, factory };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ tests
test("dialogue flows into a choice, branches, and reaches the end", () => {
  const reg = installDom();
  TINE.start({
    start: "intro",
    nodes: {
      intro: { type: "dialogue", character: "Sayori", text: "Oi!", next: "choice" },
      choice: {
        type: "choice",
        options: [
          { text: "Estou bem!", next: "happy" },
          { text: "Não muito...", next: "sad" },
        ],
      },
      happy: { type: "dialogue", character: "Sayori", text: "Que bom!", next: "end" },
      sad: { type: "dialogue", character: "Sayori", text: "Aconteceu alguma coisa?", next: "end" },
      end: { type: "end", text: "Fim." },
    },
  }, { textSpeed: 0 });

  assert.equal(TINE.current(), "intro");
  assert.equal(reg.get("#tine-speaker").textContent, "Sayori");
  assert.equal(reg.get("#tine-text").textContent, "Oi!");

  TINE.next();
  assert.equal(TINE.current(), "choice");
  const buttons = reg.get("#tine-choices").children;
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0].textContent, "Estou bem!");

  // next() does not advance past a choice.
  TINE.next();
  assert.equal(TINE.current(), "choice");

  buttons[1].click();
  assert.equal(TINE.current(), "sad");
  assert.equal(reg.get("#tine-text").textContent, "Aconteceu alguma coisa?");

  TINE.next();
  assert.equal(TINE.current(), "end");
  assert.equal(reg.get("#tine-ending").style.display, "flex");

  // next() at the end is a no-op.
  TINE.next();
  assert.equal(TINE.current(), "end");
});

test("typing effect reveals progressively and next() completes the line", async () => {
  const reg = installDom();
  const full = "Um texto bem comprido para digitar aos poucos.";
  TINE.start({
    start: "a",
    nodes: {
      a: { type: "dialogue", text: full, next: "b" },
      b: { type: "dialogue", text: "segunda", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 2 });

  const shownNow = reg.get("#tine-text").textContent;
  assert.ok(shownNow.length < full.length, "text should start partial");
  TINE.next();
  assert.equal(reg.get("#tine-text").textContent, full);

  // Fresh start: natural completion without pressing next.
  TINE.start({
    start: "a",
    nodes: {
      a: { type: "dialogue", text: "curto", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 1 });
  await sleep(60);
  assert.equal(reg.get("#tine-text").textContent, "curto");
});

test("variables, conditions and conditional branches", () => {
  const reg = installDom();
  const makeStory = () => ({
    start: "meet",
    nodes: {
      meet: {
        type: "dialogue", character: "Mika", text: "Oi!",
        set: { affection: 1, met_mika: true },
        next: "choice",
      },
      choice: {
        type: "choice",
        options: [
          // Hidden until affection grows — filters out at this point.
          { text: "Segredo", next: "secret", if: "affection >= 2" },
          { text: "Conversar", next: "chat", set: { affection: 2 } },
          { text: "Ir embora", next: "leave", set: { affection: 0 } },
        ],
      },
      chat: { type: "dialogue", text: "Que legal!", next: "branch" },
      leave: { type: "dialogue", text: "Até logo.", next: "branch" },
      secret: { type: "dialogue", text: "Você descobriu!", next: "end" },
      branch: {
        type: "if",
        condition: "affection >= 2 && met_mika == true",
        then: "good_end",
        else: "plain_end",
      },
      good_end: { type: "end", text: "Final bom" },
      plain_end: { type: "end", text: "Final simples" },
      end: { type: "end" },
    },
  });

  TINE.start(makeStory(), { textSpeed: 0 });
  assert.equal(TINE.getVariable("affection"), 1);
  TINE.next();
  const labels = reg.get("#tine-choices").children.map((b) => b.textContent);
  assert.deepEqual(labels, ["Conversar", "Ir embora"]);

  reg.get("#tine-choices").children[0].click();
  assert.equal(TINE.getVariable("affection"), 2);
  TINE.next(); // chat -> branch -> good_end
  assert.equal(TINE.current(), "good_end");
  assert.equal(reg.get("#tine-text").textContent, "Final bom");

  // Other branch.
  TINE.start(makeStory(), { textSpeed: 0 });
  TINE.next();
  reg.get("#tine-choices").children[1].click();
  TINE.next();
  assert.equal(TINE.current(), "plain_end");

  // API setters feed the same condition evaluation.
  TINE.setVariable("affection", 5);
  assert.equal(TINE.getVariable("affection"), 5);
});

test("stage: background, characters at positions, music and sfx", () => {
  const reg = installDom();
  const audio = audioFactoryLog();
  TINE.start({
    start: "classroom",
    nodes: {
      classroom: {
        type: "dialogue", character: "Mika", text: "Bom dia!",
        background: "assets/backgrounds/classroom.png",
        characters: [
          { id: "mika", position: "left", sprite: "assets/characters/mika-happy.png", expression: "happy" },
          { id: "daichi", position: "right", sprite: "assets/characters/daichi-normal.png", expression: "normal" },
        ],
        music: { src: "assets/music/calm.mp3", volume: 0.4, loop: true },
        sfx: { src: "assets/sounds/blip.mp3", volume: 0.9 },
        next: "park",
      },
      park: {
        type: "dialogue", character: "Mika", text: "Vamos ao parque.",
        background: "assets/backgrounds/park.png",
        characters: [
          { id: "mika", position: "center", sprite: "assets/characters/mika-normal.png", expression: "normal" },
        ],
        music: null,
        next: "end",
      },
      end: { type: "end" },
    },
  }, { textSpeed: 0, audioFactory: audio.factory });

  assert.match(reg.get("#tine-background").style.backgroundImage, /classroom\.png/);
  const chars = reg.get("#tine-characters").children;
  assert.equal(chars.length, 2);
  assert.equal(chars[0].className, "tine-character tine-character--left");
  assert.equal(chars[0].src, "assets/characters/mika-happy.png");
  assert.equal(chars[0].attributes["data-expression"], "happy");
  assert.equal(chars[1].className, "tine-character tine-character--right");

  const music = audio.created[0];
  assert.equal(music.src, "assets/music/calm.mp3");
  assert.equal(music.volume, 0.4);
  assert.equal(music.loop, true);
  assert.equal(music.played, true);
  const sfx = audio.created[1];
  assert.equal(sfx.src, "assets/sounds/blip.mp3");
  assert.equal(sfx.volume, 0.9);
  assert.equal(sfx.played, true);

  TINE.next();
  assert.match(reg.get("#tine-background").style.backgroundImage, /park\.png/);
  const chars2 = reg.get("#tine-characters").children;
  assert.equal(chars2.length, 1);
  assert.equal(chars2[0].className, "tine-character tine-character--center");
  assert.equal(chars2[0].src, "assets/characters/mika-normal.png");
  assert.equal(music.paused, true, "music: null must stop playback");
});

test("save and load restore node, variables and stage", () => {
  const reg = installDom();
  TINE.start({
    start: "one",
    nodes: {
      one: {
        type: "dialogue", text: "um",
        background: "assets/backgrounds/a.png",
        set: { pontos: 3 },
        next: "two",
      },
      two: { type: "dialogue", text: "dois", next: "three" },
      three: { type: "dialogue", text: "três", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  TINE.next();
  assert.equal(TINE.current(), "two");
  assert.equal(TINE.save("slot1"), true);
  assert.equal(TINE.hasSave("slot1"), true);

  TINE.setVariable("pontos", 99);
  reg.get("#tine-background").style.backgroundImage = "tampered";
  TINE.next();
  assert.equal(TINE.current(), "three");

  assert.equal(TINE.load("slot1"), true);
  assert.equal(TINE.current(), "two");
  assert.equal(TINE.getVariable("pontos"), 3);
  assert.match(reg.get("#tine-background").style.backgroundImage, /a\.png/);

  assert.equal(TINE.load("nao-existe"), false);
  assert.equal(TINE.deleteSave("slot1"), true);
  assert.equal(TINE.hasSave("slot1"), false);
});

test("restart resets variables and stage", () => {
  const reg = installDom();
  TINE.start({
    start: "a",
    nodes: {
      a: {
        type: "dialogue", text: "a",
        background: "assets/backgrounds/x.png",
        set: { x: 1 },
        next: "b",
      },
      b: { type: "dialogue", text: "b", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  TINE.next();
  TINE.setVariable("x", 42);
  TINE.restart();
  assert.equal(TINE.current(), "a");
  assert.equal(reg.get("#tine-text").textContent, "a");
  assert.equal(TINE.getVariable("x"), 1); // re-applied by the start node
});

test("invalid stories fail with clear errors", () => {
  installDom();
  assert.throws(() => TINE.start(null), /story must be an object/);
  assert.throws(() => TINE.start({ start: "x", nodes: {} }), /does not exist/);
  TINE.start({ start: "a", nodes: { a: { type: "dialogue", text: "oi", next: "missing" } } }, { textSpeed: 0 });
  assert.throws(() => TINE.next(), /node "missing" not found/);
});

test("examples/test-novel plays through to both endings", () => {
  const root = path.join(__dirname, "../../examples/test-novel");
  const storySrc = fs.readFileSync(path.join(root, "story.js"), "utf8");
  const win = {};
  new Function("window", storySrc)(win);
  const story = win.novelStory;
  assert.ok(story, "example must define window.novelStory");

  // Every referenced asset must exist inside the example.
  const refs = new Set([...storySrc.matchAll(/assets\/[A-Za-z0-9_./-]+/g)].map((m) => m[0]));
  assert.ok(refs.size >= 8, "example should reference several assets");
  for (const ref of refs) {
    assert.ok(fs.existsSync(path.join(root, ref)), `missing example asset: ${ref}`);
  }

  const reg = installDom();
  const choiceByText = (label) =>
    reg.get("#tine-choices").children.find((b) => b.textContent === label);

  // Good path: help Mika (affection 2), unlock the confession option.
  TINE.start(story, { textSpeed: 0 });
  TINE.next(); // morning -> daichi_arrives
  TINE.next(); // -> first_choice
  choiceByText("Ajudar Mika com os livros").click();
  TINE.next(); // helped -> park
  TINE.next(); // park -> second_choice
  const confession = choiceByText("Contar o que você sente");
  assert.ok(confession, "confession option must be unlocked at affection 2");
  confession.click();
  TINE.next(); // confession -> ending_branch -> good_ending
  assert.equal(TINE.current(), "good_ending");
  assert.match(reg.get("#tine-text").textContent, /Final bom/);

  // Bittersweet path: leave alone (affection 0), confession stays hidden.
  TINE.start(story, { textSpeed: 0 });
  TINE.next();
  TINE.next();
  choiceByText("Sair sem dizer nada").click();
  TINE.next(); // left_alone -> park
  TINE.next(); // park -> second_choice
  assert.equal(choiceByText("Contar o que você sente"), undefined);
  choiceByText("Só agradecer pelo dia").click();
  TINE.next(); // thanks -> ending_branch -> bittersweet_ending
  assert.equal(TINE.current(), "bittersweet_ending");
  assert.match(reg.get("#tine-text").textContent, /agridoce/);
});

test("custom selectors are honored", () => {
  const reg = installDom(["#stage", "#bg", "#chars", "#box", "#who", "#line", "#opts", "#fin"]);
  TINE.start({
    start: "a",
    nodes: {
      a: {
        type: "dialogue", character: "Ren", text: "custom",
        background: "assets/backgrounds/opt.png",
        characters: [{ id: "ren", position: "right", sprite: "assets/characters/ren.png" }],
        next: "end",
      },
      end: { type: "end", text: "fim" },
    },
  }, {
    textSpeed: 0,
    selectors: {
      stage: "#stage", background: "#bg", characters: "#chars",
      dialogueBox: "#box", speaker: "#who", text: "#line",
      choices: "#opts", ending: "#fin",
    },
  });

  assert.equal(reg.get("#who").textContent, "Ren");
  assert.equal(reg.get("#line").textContent, "custom");
  assert.match(reg.get("#bg").style.backgroundImage, /opt\.png/);
  assert.equal(reg.get("#chars").children.length, 1);

  // Clicking the configured dialogue box advances.
  reg.get("#box").click();
  assert.equal(TINE.current(), "end");
  assert.equal(reg.get("#fin").style.display, "flex");
});
