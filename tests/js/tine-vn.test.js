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
  "#tine-speaker", "#tine-text", "#tine-choices", "#tine-ending", "#tine-cg",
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

test("examples/test-novel plays through to both endings", async () => {
  const root = path.join(__dirname, "../../examples/test-novel");
  const storySrc = fs.readFileSync(path.join(root, "story.js"), "utf8");
  const defsSrc = fs.readFileSync(path.join(root, "definitions.js"), "utf8");
  const win = {};
  new Function("window", defsSrc)(win);
  new Function("window", storySrc)(win);
  const story = win.novelStory;
  const definitions = win.novelDefinitions;
  assert.ok(story, "example must define window.novelStory");
  assert.ok(definitions, "example must define window.novelDefinitions");

  // Every asset registered in definitions must exist inside the example.
  const refs = new Set([...defsSrc.matchAll(/assets\/[A-Za-z0-9_./-]+/g)].map((m) => m[0]));
  assert.ok(refs.size >= 8, "example should reference several assets");
  for (const ref of refs) {
    assert.ok(fs.existsSync(path.join(root, ref)), `missing example asset: ${ref}`);
  }

  const reg = installDom();
  const choiceByText = (label) =>
    reg.get("#tine-choices").children.find((b) => b.textContent === label);

  // Good path: help Mika (affection 2), unlock the confession option.
  TINE.start(story, { textSpeed: 0, definitions });
  await sleep(550); // morning_scene fade (400ms) must finish first
  TINE.next(); // morning -> daichi_show (slide-right 500ms) ...
  await sleep(650); // ... which must finish before daichi_arrives renders
  TINE.next(); // -> first_choice
  choiceByText("Ajudar Mika com os livros").click();
  TINE.next(); // helped -> park (dissolve 600ms) ...
  await sleep(750); // ... which must finish before park renders
  TINE.next(); // park -> second_choice
  const confession = choiceByText("Contar o que você sente");
  assert.ok(confession, "confession option must be unlocked at affection 2");
  confession.click();
  TINE.next(); // confession -> show_cg (auto) -> after_cg dialogue
  assert.equal(TINE.current(), "after_cg");
  assert.equal(reg.get("#tine-cg").style.display, "block");
  assert.equal(reg.get("#tine-cg").children[0].src, "assets/cg/first-day.png");
  TINE.next(); // after_cg -> hide_cg (auto) -> ending_branch -> good_ending
  assert.equal(TINE.current(), "good_ending");
  assert.equal(reg.get("#tine-cg").style.display, "none");
  assert.match(reg.get("#tine-text").textContent, /Final bom/);

  // Bittersweet path: leave alone (affection 0), confession stays hidden.
  TINE.start(story, { textSpeed: 0, definitions });
  await sleep(550);
  TINE.next(); // morning -> daichi_show slide
  await sleep(650);
  TINE.next(); // -> first_choice
  choiceByText("Sair sem dizer nada").click();
  await sleep(550); // mika_sad_show fade (400ms)
  TINE.next(); // left_alone -> park (dissolve)
  await sleep(750);
  TINE.next(); // park -> second_choice
  assert.equal(choiceByText("Contar o que você sente"), undefined);
  choiceByText("Só agradecer pelo dia").click();
  TINE.next(); // thanks -> ending_branch -> bittersweet_ending
  assert.equal(TINE.current(), "bittersweet_ending");
  assert.match(reg.get("#tine-text").textContent, /agridoce/);
});

test("definitions resolve ids for scene, character, audio and cg nodes", () => {
  const reg = installDom();
  const audio = audioFactoryLog();
  const definitions = {
    characters: {
      sayori: {
        name: "Sayori",
        defaultExpression: "normal",
        expressions: {
          normal: "assets/characters/sayori/normal.png",
          happy: "assets/characters/sayori/happy.png",
          sad: "assets/characters/sayori/sad.png",
        },
      },
    },
    backgrounds: { classroom: "assets/backgrounds/classroom.png" },
    music: { main_theme: "assets/music/main-theme.ogg" },
    sounds: { door: "assets/sounds/door.ogg" },
    cg: { sayori_event: "assets/cg/sayori-event.png" },
  };

  TINE.start({
    start: "intro",
    nodes: {
      intro: { type: "scene", background: "classroom", next: "appears" },
      appears: {
        type: "character", action: "show", character: "sayori",
        expression: "happy", position: "left", next: "line1",
      },
      line1: {
        type: "dialogue", character: "sayori", text: "Oi!",
        next: "sad_now",
      },
      sad_now: {
        type: "character", action: "expression", character: "sayori",
        expression: "sad", next: "line2",
      },
      line2: {
        type: "dialogue", character: "sayori", text: "Triste...",
        next: "music_on",
      },
      music_on: {
        type: "audio", action: "music", resource: "main_theme",
        volume: 0.25, loop: false, next: "door_sfx",
      },
      door_sfx: {
        type: "audio", action: "sound", resource: "door", next: "show_event",
      },
      show_event: {
        type: "cg", action: "show", resource: "sayori_event", next: "after_event",
      },
      after_event: {
        type: "dialogue", character: "sayori", text: "Olha isso!",
        next: "hide_event",
      },
      hide_event: { type: "cg", action: "hide", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0, definitions, audioFactory: audio.factory });

  // scene node resolved the background id without leaving the start node.
  assert.equal(TINE.current(), "line1");
  assert.match(reg.get("#tine-background").style.backgroundImage, /classroom\.png/);
  // Speaker name comes from the definition, sprite from the expression.
  assert.equal(reg.get("#tine-speaker").textContent, "Sayori");
  let chars = reg.get("#tine-characters").children;
  assert.equal(chars[0].src, "assets/characters/sayori/happy.png");
  assert.equal(chars[0].alt, "Sayori");

  TINE.next(); // line1 -> sad_now (auto) -> line2, position kept
  assert.equal(TINE.current(), "line2");
  chars = reg.get("#tine-characters").children;
  assert.equal(chars.length, 1);
  assert.equal(chars[0].src, "assets/characters/sayori/sad.png");
  assert.equal(chars[0].className, "tine-character tine-character--left");

  TINE.next(); // line2 -> music_on (auto) -> door_sfx (auto) -> show_event (auto) -> after_event
  assert.equal(TINE.current(), "after_event");
  assert.equal(audio.created[0].src, "assets/music/main-theme.ogg");
  assert.equal(audio.created[0].volume, 0.25);
  assert.equal(audio.created[0].loop, false);
  assert.equal(audio.created[1].src, "assets/sounds/door.ogg");
  assert.equal(reg.get("#tine-cg").style.display, "block");
  assert.equal(reg.get("#tine-cg").children[0].src, "assets/cg/sayori-event.png");

  TINE.next(); // after_event -> hide_event (auto) -> end
  assert.equal(TINE.current(), "end");
  assert.equal(reg.get("#tine-cg").style.display, "none");

  // Definition getters.
  assert.equal(TINE.getCharacter("sayori").name, "Sayori");
  assert.equal(TINE.getExpression("sayori", "happy"), "assets/characters/sayori/happy.png");
  assert.equal(TINE.getExpression("sayori"), "assets/characters/sayori/normal.png");
  assert.equal(TINE.getBackground("classroom"), "assets/backgrounds/classroom.png");
  assert.equal(TINE.getMusic("main_theme"), "assets/music/main-theme.ogg");
  assert.equal(TINE.getSound("door"), "assets/sounds/door.ogg");
  assert.equal(TINE.getCG("sayori_event"), "assets/cg/sayori-event.png");
  assert.throws(() => TINE.getCharacter("monika"), /unknown character "monika"/);
  assert.throws(() => TINE.getBackground("gym"), /unknown background "gym"/);
});

test("unknown expressions and characters warn instead of failing silently", () => {
  const reg = installDom();
  TINE.start({
    start: "a",
    nodes: {
      a: {
        type: "character", action: "show", character: "sayori",
        expression: "crying", position: "center", next: "dialogue_12",
      },
      dialogue_12: {
        type: "dialogue", character: "sayori", text: "sniff", next: "b",
      },
      b: { type: "dialogue", character: "monika", text: "hello", next: "end" },
      end: { type: "end" },
    },
  }, {
    textSpeed: 0,
    definitions: {
      characters: {
        sayori: {
          name: "Sayori", defaultExpression: "normal",
          expressions: { normal: "assets/characters/sayori/normal.png" },
        },
      },
    },
  });

  // Unknown expression fell back to the default sprite, with a warning
  // naming the node responsible.
  const chars = reg.get("#tine-characters").children;
  assert.equal(chars[0].src, "assets/characters/sayori/normal.png");
  const warnings = TINE.getWarnings();
  assert.ok(
    warnings.some((w) => w.message.includes('unknown expression "crying"') && w.node === "a"),
    `expected expression warning, got ${JSON.stringify(warnings)}`,
  );

  TINE.next(); // dialogue_12 -> b (unknown character "monika")
  assert.equal(reg.get("#tine-speaker").textContent, "monika");
  assert.ok(
    TINE.getWarnings().some(
      (w) => w.message.includes('Unknown character "monika"') && w.node === "b",
    ),
    `expected character warning, got ${JSON.stringify(TINE.getWarnings())}`,
  );
});

test("all seven built-in positions render their slots", () => {
  const reg = installDom();
  const positions = [
    "far-left", "left", "center-left", "center",
    "center-right", "right", "far-right",
  ];
  assert.deepEqual(TINE.CHARACTER_POSITIONS, positions);

  TINE.start({
    start: "all",
    nodes: {
      all: {
        type: "dialogue", text: "sete",
        characters: positions.map((position, i) => ({
          id: "c" + i, position, sprite: `assets/characters/c${i}.png`,
        })),
        next: "clear",
      },
      clear: { type: "dialogue", text: "limpa", characters: [], next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  const rendered = reg.get("#tine-characters").children.map((el) => el.className);
  assert.deepEqual(
    rendered,
    positions.map((p) => "tine-character tine-character--" + p),
  );

  // Positions survive a save/load round-trip.
  assert.equal(TINE.save("pos"), true);
  TINE.next();
  assert.equal(reg.get("#tine-characters").children.length, 0);
  assert.equal(TINE.load("pos"), true);
  const restored = reg.get("#tine-characters").children.map((el) => el.className);
  assert.deepEqual(restored, rendered);
});

test("omitted positions auto-distribute; expression swaps keep position", () => {
  const reg = installDom();
  const defsFor = (id) => ({
    name: id.toUpperCase(),
    defaultExpression: "normal",
    expressions: {
      normal: `assets/characters/${id}-normal.png`,
      happy: `assets/characters/${id}-happy.png`,
    },
  });
  TINE.start({
    start: "show_a",
    nodes: {
      show_a: { type: "character", action: "show", character: "a", next: "show_b" },
      show_b: { type: "character", action: "show", character: "b", next: "show_c" },
      show_c: { type: "character", action: "show", character: "c", next: "a_happy" },
      a_happy: {
        type: "character", action: "expression", character: "a",
        expression: "happy", next: "custom",
      },
      custom: {
        type: "character", action: "show", character: "a",
        position: "near-left", next: "end",
      },
      end: { type: "end" },
    },
  }, {
    textSpeed: 0,
    definitions: { characters: { a: defsFor("a"), b: defsFor("b"), c: defsFor("c") } },
  });

  // All three shows are automatic (no dialogue in between), so by now the
  // stage holds a/b/c at center / center-left / center-right, and the
  // expression swap kept a at center with the happy sprite. The custom
  // position then moved a to its own CSS class.
  const byId = {};
  for (const el of reg.get("#tine-characters").children) {
    byId[el.attributes["data-character-id"]] = el;
  }
  assert.equal(byId.a.className, "tine-character tine-character--near-left");
  assert.equal(byId.a.src, "assets/characters/a-happy.png");
  assert.equal(byId.b.className, "tine-character tine-character--center-left");
  assert.equal(byId.c.className, "tine-character tine-character--center-right");
});

test("fade transition blocks the next node until it finishes", async () => {
  const reg = installDom();
  TINE.start({
    start: "room",
    nodes: {
      room: {
        type: "dialogue", text: "na sala", background: "assets/backgrounds/a.png",
        characters: [{ id: "mika", sprite: "assets/characters/mika.png" }],
        next: "park_scene",
      },
      park_scene: {
        type: "scene", background: "assets/backgrounds/b.png",
        transition: { type: "fade", duration: 40 }, next: "park_line",
      },
      park_line: { type: "dialogue", text: "no parque", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  assert.equal(reg.get("#tine-text").textContent, "na sala");
  TINE.next(); // enters the fade: park_line must not render yet
  assert.equal(TINE.current(), "park_scene");
  assert.equal(reg.get("#tine-text").textContent, "na sala");
  assert.ok(reg.get("#tine-background").classList.contains("tine-fade-out"));
  // Characters stay on stage untouched during the transition.
  assert.equal(reg.get("#tine-characters").children.length, 1);

  await sleep(90);
  assert.equal(TINE.current(), "park_line");
  assert.equal(reg.get("#tine-text").textContent, "no parque");
  assert.match(reg.get("#tine-background").style.backgroundImage, /b\.png/);
  assert.ok(!reg.get("#tine-background").classList.contains("tine-fade-out"));
  assert.equal(reg.get("#tine-characters").children.length, 1);
});

test("dissolve crossfades a new layer over the old background", async () => {
  const reg = installDom();
  TINE.start({
    start: "a",
    nodes: {
      a: {
        type: "dialogue", text: "antes", background: "assets/backgrounds/a.png",
        next: "b_scene",
      },
      b_scene: {
        type: "scene", background: "assets/backgrounds/b.png",
        transition: "dissolve", next: "b",
      },
      b: { type: "dialogue", text: "depois", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0, transitionMs: 40 });

  TINE.next();
  // Mid-dissolve: a fading layer sits over the still-current background,
  // and the next dialogue has not rendered.
  const bg = reg.get("#tine-background");
  assert.equal(bg.children.length, 1);
  assert.equal(bg.children[0].className, "tine-background-layer");
  assert.match(bg.children[0].style.backgroundImage, /b\.png/);
  assert.equal(reg.get("#tine-text").textContent, "antes");

  await sleep(90);
  assert.equal(reg.get("#tine-text").textContent, "depois");
  assert.equal(bg.children.length, 0, "layer must be cleaned up");
  assert.match(bg.style.backgroundImage, /b\.png/);
});

test("none and absent transitions swap instantly; invalid ones warn", async () => {
  const reg = installDom();
  TINE.start({
    start: "a",
    nodes: {
      a: { type: "dialogue", text: "a", background: "assets/backgrounds/a.png", next: "s1" },
      s1: {
        type: "scene", background: "assets/backgrounds/b.png",
        transition: { type: "none", duration: 500 }, next: "b",
      },
      b: { type: "dialogue", text: "b", next: "s2" },
      s2: {
        type: "scene", background: "assets/backgrounds/c.png",
        transition: { type: "sparkle", duration: 500 }, next: "c",
      },
      c: { type: "dialogue", text: "c", next: "s3" },
      s3: { type: "scene", background: "assets/backgrounds/d.png", next: "d" },
      d: { type: "dialogue", text: "d", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  TINE.next(); // a -> s1 (none: synchronous)
  assert.equal(TINE.current(), "b");
  assert.match(reg.get("#tine-background").style.backgroundImage, /b\.png/);

  TINE.next(); // b -> s2 (invalid type: warns, still synchronous)
  assert.equal(TINE.current(), "c");
  assert.ok(
    TINE.getWarnings().some((w) => w.message.includes('Unknown transition type "sparkle"')),
    JSON.stringify(TINE.getWarnings()),
  );

  TINE.next(); // c -> s3 (absent: legacy instant behavior)
  assert.equal(TINE.current(), "d");
  assert.match(reg.get("#tine-background").style.backgroundImage, /d\.png/);
});

test("prefers-reduced-motion forces instant transitions", async () => {
  const reg = installDom();
  const previous = global.matchMedia;
  global.matchMedia = (query) => ({
    media: query,
    matches: query.includes("prefers-reduced-motion"),
    addEventListener() {},
    removeEventListener() {},
  });
  try {
    TINE.start({
      start: "a",
      nodes: {
        a: { type: "dialogue", text: "a", background: "assets/backgrounds/a.png", next: "s" },
        s: {
          type: "scene", background: "assets/backgrounds/b.png",
          transition: { type: "fade", duration: 5000 }, next: "b",
        },
        b: { type: "dialogue", text: "b", next: "end" },
        end: { type: "end" },
      },
    }, { textSpeed: 0 });
    TINE.next();
    assert.equal(TINE.current(), "b", "reduced motion must not wait");
    assert.equal(reg.get("#tine-text").textContent, "b");
  } finally {
    if (previous === undefined) delete global.matchMedia;
    else global.matchMedia = previous;
  }
  await sleep(10);
});

test("slide-left show animates into position and blocks the next node", async () => {
  const reg = installDom();
  TINE.start({
    start: "enter",
    nodes: {
      enter: {
        type: "character", action: "show", character: "mika",
        expression: "normal", position: "center-right",
        transition: { type: "slide-left", duration: 40 }, next: "line",
      },
      line: { type: "dialogue", character: "mika", text: "cheguei", next: "end" },
      end: { type: "end" },
    },
  }, {
    textSpeed: 0,
    definitions: {
      characters: {
        mika: {
          name: "Mika", defaultExpression: "normal",
          expressions: { normal: "assets/characters/mika-normal.png" },
        },
      },
    },
  });

  // Mid-animation: dialogue not rendered yet, element entering from left.
  assert.equal(TINE.current(), "enter");
  assert.equal(reg.get("#tine-text").textContent, "");
  const el = reg.get("#tine-characters").children[0];
  assert.equal(el.className, "tine-character tine-character--center-right");
  assert.equal(el.style.translate, "-240px 0px");

  await sleep(90);
  assert.equal(TINE.current(), "line");
  assert.equal(reg.get("#tine-text").textContent, "cheguei");
  assert.equal(reg.get("#tine-characters").children[0], el, "same element kept");
  assert.equal(el.style.translate, "", "inline animation styles cleaned up");
  assert.equal(el.className, "tine-character tine-character--center-right");
});

test("fade hide animates out before removing the character", async () => {
  const reg = installDom();
  TINE.start({
    start: "on_stage",
    nodes: {
      on_stage: {
        type: "dialogue", text: "oi",
        characters: [{ id: "mika", sprite: "assets/characters/mika.png", position: "left" }],
        next: "exit",
      },
      exit: {
        type: "character", action: "hide", character: "mika",
        transition: { type: "fade", duration: 40 }, next: "alone",
      },
      alone: { type: "dialogue", text: "sozinha", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });

  TINE.next(); // -> exit (fading out, still in the DOM)
  assert.equal(TINE.current(), "exit");
  assert.equal(reg.get("#tine-characters").children.length, 1);
  assert.equal(reg.get("#tine-characters").children[0].style.opacity, "0");
  assert.equal(reg.get("#tine-text").textContent, "oi");

  await sleep(90);
  assert.equal(TINE.current(), "alone");
  assert.equal(reg.get("#tine-characters").children.length, 0);
});

test("expression swaps keep element, position and other characters untouched", () => {
  const reg = installDom();
  const defsFor = (id) => ({
    name: id,
    defaultExpression: "normal",
    expressions: {
      normal: `assets/characters/${id}-normal.png`,
      happy: `assets/characters/${id}-happy.png`,
    },
  });
  TINE.start({
    start: "both",
    nodes: {
      both: {
        type: "dialogue", text: "oi",
        characters: [
          { id: "mika", position: "left", expression: "normal" },
          { id: "daichi", position: "far-right", expression: "normal" },
        ],
        next: "mika_happy",
      },
      mika_happy: {
        type: "character", action: "expression", character: "mika",
        expression: "happy", next: "after",
      },
      after: { type: "dialogue", text: "que bom", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0, definitions: { characters: { mika: defsFor("mika"), daichi: defsFor("daichi") } } });

  const mikaEl = reg.get("#tine-characters").children[0];
  const daichiEl = reg.get("#tine-characters").children[1];
  TINE.next(); // expression node is synchronous: no animation restart
  assert.equal(TINE.current(), "after");
  const kids = reg.get("#tine-characters").children;
  assert.equal(kids[0], mikaEl);
  assert.equal(kids[1], daichiEl);
  assert.equal(mikaEl.src, "assets/characters/mika-happy.png");
  assert.equal(mikaEl.className, "tine-character tine-character--left");
  assert.equal(mikaEl.style.translate || "", "");
});

test("every character transition type animates and cleans up", async () => {
  for (const type of ["fade", "slide-left", "slide-right", "slide-up", "slide-down", "instant"]) {
    const reg = installDom();
    TINE.start({
      start: "enter",
      nodes: {
        enter: {
          type: "character", action: "show", character: "mika",
          transition: { type, duration: 5 }, next: "line",
        },
        line: { type: "dialogue", text: "oi", next: "end" },
        end: { type: "end" },
      },
    }, { textSpeed: 0 });
    await sleep(40);
    assert.equal(TINE.current(), "line", `${type} should reach the dialogue`);
    const el = reg.get("#tine-characters").children[0];
    assert.equal(el.style.translate || "", "", `${type} translate cleaned`);
    assert.equal(el.style.opacity || "", "", `${type} opacity cleaned`);
  }
});

test("invalid character transitions warn and stay instant; reduced motion too", async () => {
  const reg = installDom();
  TINE.start({
    start: "enter",
    nodes: {
      enter: {
        type: "character", action: "show", character: "mika",
        transition: { type: "spin", duration: 5000 }, next: "line",
      },
      line: { type: "dialogue", text: "oi", next: "end" },
      end: { type: "end" },
    },
  }, { textSpeed: 0 });
  assert.equal(TINE.current(), "line");
  assert.ok(
    TINE.getWarnings().some((w) => w.message.includes('Unknown character transition type "spin"')),
    JSON.stringify(TINE.getWarnings()),
  );

  const previous = global.matchMedia;
  global.matchMedia = (q) => ({ media: q, matches: q.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {} });
  try {
    const reg2 = installDom();
    TINE.start({
      start: "enter",
      nodes: {
        enter: {
          type: "character", action: "show", character: "mika",
          transition: { type: "slide-left", duration: 5000 }, next: "line",
        },
        line: { type: "dialogue", text: "oi", next: "end" },
        end: { type: "end" },
      },
    }, { textSpeed: 0 });
    assert.equal(TINE.current(), "line", "reduced motion must not wait");
    assert.equal(reg2.get("#tine-characters").children.length, 1);
  } finally {
    if (previous === undefined) delete global.matchMedia;
    else global.matchMedia = previous;
  }
  await sleep(5);
});

test("blocked music playback is logged and retried after a user gesture", async () => {
  installDom();
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  const gestureHandlers = [];
  console.log = (...args) => logs.push(args.join(" "));
  console.error = (...args) => errors.push(args.join(" "));
  global.addEventListener = (type, fn) => gestureHandlers.push(fn);

  let playCalls = 0;
  const factory = (src) => ({
    src,
    volume: 1,
    loop: false,
    play() {
      playCalls += 1;
      if (playCalls === 1) {
        const err = new Error("play() failed because the user didn't interact with the document first");
        err.name = "NotAllowedError";
        return Promise.reject(err);
      }
      return Promise.resolve();
    },
    pause() {},
  });

  try {
    TINE.start({
      start: "intro",
      nodes: {
        intro: { type: "scene", background: "assets/backgrounds/a.png", next: "music_on" },
        music_on: { type: "audio", action: "music", resource: "main_theme", loop: true, next: "line" },
        line: { type: "dialogue", text: "oi", next: "end" },
        end: { type: "end" },
      },
    }, {
      textSpeed: 0,
      definitions: { music: { main_theme: "assets/music/main.mp3" } },
      audioFactory: factory,
    });

    await sleep(20);
    assert.equal(playCalls, 1);
    assert.ok(
      logs.some((l) => l.includes('Music found: "assets/music/main.mp3"')),
      `expected found log, got: ${logs.join(" | ")}`,
    );
    assert.ok(
      errors.some((l) => l.includes("Music playback failed") && l.includes("NotAllowedError")),
      `expected playback error log, got: ${errors.join(" | ")}`,
    );
    assert.ok(
      TINE.getWarnings().some((w) => w.message.includes("Music playback failed")),
      `expected runtime warning, got: ${JSON.stringify(TINE.getWarnings())}`,
    );

    // First user gesture unlocks and retries playback.
    gestureHandlers.forEach((fn) => fn({ type: "pointerdown" }));
    await sleep(20);
    assert.equal(playCalls, 2);
    assert.ok(logs.some((l) => l.includes("Retrying music playback")), logs.join(" | "));
    assert.ok(logs.some((l) => l.includes('Music playing: "assets/music/main.mp3"')), logs.join(" | "));
  } finally {
    console.log = origLog;
    console.error = origError;
    delete global.addEventListener;
  }
});

test("media load failures are logged with the browser error code", async () => {
  installDom();
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(" "));
  console.error = (...args) => errors.push(args.join(" "));

  const handlers = {};
  const audio = {
    src: "",
    volume: 1,
    loop: false,
    error: null,
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    play() { return Promise.resolve(); },
    pause() {},
  };

  try {
    TINE.start({
      start: "music_on",
      nodes: {
        music_on: { type: "audio", action: "music", resource: "main_theme", next: "end" },
        end: { type: "end" },
      },
    }, {
      textSpeed: 0,
      definitions: { music: { main_theme: "assets/music/main.mp3" } },
      audioFactory: () => audio,
    });

    (handlers.canplay || []).forEach((fn) => fn());
    assert.ok(logs.some((l) => l.includes('Music loaded: "assets/music/main.mp3"')), logs.join(" | "));

    audio.error = { code: 4 };
    (handlers.error || []).forEach((fn) => fn());
    assert.ok(
      errors.some((l) => l.includes("MEDIA_ERR_SRC_NOT_SUPPORTED")),
      errors.join(" | "),
    );
    assert.ok(
      TINE.getWarnings().some((w) => w.message.includes("MEDIA_ERR_SRC_NOT_SUPPORTED")),
      JSON.stringify(TINE.getWarnings()),
    );
  } finally {
    console.log = origLog;
    console.error = origError;
  }
  await sleep(5);
});

test("music loads via fetch/blob when no audioFactory is given", async () => {
  installDom();
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(" "));
  const instances = [];
  const revoked = [];
  class FakeAudio {
    constructor(src) { this.src = src || ""; this.volume = 1; this.loop = false; this.played = false; instances.push(this); }
    play() { this.played = true; return Promise.resolve(); }
    pause() {}
    addEventListener() {}
  }
  const origFetch = global.fetch;
  const origAudio = global.Audio;
  const origCreate = global.URL && global.URL.createObjectURL;
  const origRevoke = global.URL && global.URL.revokeObjectURL;
  global.fetch = async (src) => {
    assert.equal(src, "assets/music/main.mp3");
    return { ok: true, status: 200, blob: async () => ({ size: 4321, type: "audio/mpeg" }) };
  };
  global.Audio = FakeAudio;
  global.URL.createObjectURL = () => "blob:mock-music";
  global.URL.revokeObjectURL = (url) => revoked.push(url);

  try {
    TINE.start({
      start: "music_on",
      nodes: {
        music_on: { type: "audio", action: "music", resource: "main_theme", loop: true, next: "line" },
        line: { type: "dialogue", text: "oi", next: "stop_here" },
        stop_here: { type: "dialogue", text: "para", music: null, next: "end" },
        end: { type: "end" },
      },
    }, {
      textSpeed: 0,
      definitions: { music: { main_theme: "assets/music/main.mp3" } },
    });

    await sleep(30);
    assert.equal(instances.length, 1, `logs: ${logs.join(" | ")} warnings: ${JSON.stringify(TINE.getWarnings())}`);
    assert.equal(instances[0].src, "blob:mock-music");
    assert.equal(instances[0].played, true);
    assert.equal(instances[0].loop, true);
    assert.ok(logs.some((l) => l.includes('Music fetched: "assets/music/main.mp3" (4321 bytes)')), logs.join(" | "));
    assert.ok(logs.some((l) => l.includes('Music playing: "assets/music/main.mp3"')), logs.join(" | "));

    TINE.next(); // line -> stop_here (music: null) revokes the blob URL
    assert.deepEqual(revoked, ["blob:mock-music"]);
  } finally {
    console.log = origLog;
    global.fetch = origFetch;
    if (origAudio === undefined) delete global.Audio; else global.Audio = origAudio;
    if (origCreate) global.URL.createObjectURL = origCreate;
    if (origRevoke) global.URL.revokeObjectURL = origRevoke;
  }
});

test("fetch failure falls back to direct playback with a logged warning", async () => {
  installDom();
  const errors = [];
  const origError = console.error;
  const origLog = console.log;
  console.log = () => {};
  console.error = (...args) => errors.push(args.join(" "));
  const instances = [];
  class FakeAudio {
    constructor(src) { this.src = src || ""; this.volume = 1; this.loop = false; this.played = false; instances.push(this); }
    play() { this.played = true; return Promise.resolve(); }
    pause() {}
    addEventListener() {}
  }
  const origFetch = global.fetch;
  const origAudio = global.Audio;
  global.fetch = async () => { throw new Error("NetworkError"); };
  global.Audio = FakeAudio;

  try {
    TINE.start({
      start: "music_on",
      nodes: {
        music_on: { type: "audio", action: "music", resource: "main_theme", next: "end" },
        end: { type: "end" },
      },
    }, {
      textSpeed: 0,
      definitions: { music: { main_theme: "assets/music/main.mp3" } },
    });
    await sleep(30);
    assert.equal(instances.length, 1);
    assert.equal(instances[0].src, "assets/music/main.mp3", "fallback keeps the original path");
    assert.equal(instances[0].played, true);
    assert.ok(errors.some((l) => l.includes("fetch failed") && l.includes("falling back")), errors.join(" | "));
    assert.ok(TINE.getWarnings().some((w) => w.message.includes("fetch failed")));
  } finally {
    console.error = origError;
    console.log = origLog;
    global.fetch = origFetch;
    if (origAudio === undefined) delete global.Audio; else global.Audio = origAudio;
  }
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
