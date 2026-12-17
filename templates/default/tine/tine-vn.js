/*
 * TINE VN Runtime — narrative player for Visual Novels built with TINE.
 *
 * Load order in index.html:
 *   1. tine/tine-vn.js  (this file, exposes the global `TINE`)
 *   2. story.js         (sets window.novelStory)
 *   3. script.js        (calls TINE.start(window.novelStory, options))
 *
 * The runtime renders into plain HTML elements selected by CSS selector
 * (see `options.selectors`), so the interface stays fully customizable
 * with ordinary HTML/CSS. No dependencies, no build step.
 */
(function (global) {
  "use strict";

  var SAVE_PREFIX = "tine-vn-save:";
  var MAX_AUTO_STEPS = 100;

  var DEFAULT_SELECTORS = {
    stage: "#tine-stage",
    background: "#tine-background",
    characters: "#tine-characters",
    dialogueBox: "#tine-dialogue",
    speaker: "#tine-speaker",
    text: "#tine-text",
    choices: "#tine-choices",
    ending: "#tine-ending",
  };

  // ---------------------------------------------------------------- state
  var state = null;

  function memoryStorage() {
    var map = new Map();
    return {
      getItem: function (k) { return map.has(k) ? map.get(k) : null; },
      setItem: function (k, v) { map.set(k, String(v)); },
      removeItem: function (k) { map.delete(k); },
    };
  }

  function resolveStorage(options) {
    if (options && options.storage) return options.storage;
    try {
      if (global.localStorage) return global.localStorage;
    } catch (e) { /* fall through to memory */ }
    return memoryStorage();
  }

  function doc() {
    return global.document || null;
  }

  function select(selector) {
    var d = doc();
    if (!d || !selector) return null;
    try { return d.querySelector(selector); } catch (e) { return null; }
  }

  function elOf(key) {
    if (!state) return null;
    return select(state.selectors[key]);
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  // ---------------------------------------------------------- conditions
  // Grammar: identifiers, numbers, 'strings', "strings", true/false/null,
  // comparisons (== != >= <= > <), logical operators (&& || !) and parens.
  // Example: "affection >= 2 && met_sayori"
  function tokenizeCondition(source) {
    var tokens = [];
    var i = 0;
    while (i < source.length) {
      var c = source[i];
      if (c === " " || c === "\t" || c === "\n") { i++; continue; }
      var two = source.substr(i, 2);
      if (two === "==" || two === "!=" || two === ">=" || two === "<=" || two === "&&" || two === "||") {
        tokens.push({ type: "op", value: two }); i += 2; continue;
      }
      if (c === ">" || c === "<" || c === "!" || c === "(" || c === ")") {
        tokens.push({ type: "op", value: c }); i++; continue;
      }
      if (c === "'" || c === '"') {
        var j = i + 1;
        var str = "";
        while (j < source.length && source[j] !== c) { str += source[j]; j++; }
        if (j >= source.length) throw new Error("unterminated string in condition");
        tokens.push({ type: "literal", value: str }); i = j + 1; continue;
      }
      if (/[0-9]/.test(c) || (c === "-" && /[0-9]/.test(source[i + 1] || ""))) {
        var num = "";
        while (i < source.length && /[0-9.]/.test(source[i])) { num += source[i]; i++; }
        tokens.push({ type: "literal", value: parseFloat(num) }); continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        var id = "";
        while (i < source.length && /[A-Za-z0-9_$.]/.test(source[i])) { id += source[i]; i++; }
        if (id === "true") tokens.push({ type: "literal", value: true });
        else if (id === "false") tokens.push({ type: "literal", value: false });
        else if (id === "null") tokens.push({ type: "literal", value: null });
        else tokens.push({ type: "identifier", value: id });
        continue;
      }
      throw new Error("unexpected character '" + c + "'");
    }
    return tokens;
  }

  function evaluateCondition(source, variables) {
    if (typeof source === "boolean") return source;
    if (typeof source !== "string") {
      throw new Error("condition must be a string, got " + typeof source);
    }
    var tokens = tokenizeCondition(source);
    var pos = 0;

    function peek() { return tokens[pos]; }
    function nextTok() { return tokens[pos++]; }
    function fail(msg) { throw new Error(msg + " in condition \"" + source + "\""); }

    function parseOr() {
      var left = parseAnd();
      while (peek() && peek().type === "op" && peek().value === "||") {
        nextTok();
        var right = parseAnd();
        left = Boolean(left) || Boolean(right);
      }
      return left;
    }

    function parseAnd() {
      var left = parseComparison();
      while (peek() && peek().type === "op" && peek().value === "&&") {
        nextTok();
        var right = parseComparison();
        left = Boolean(left) && Boolean(right);
      }
      return left;
    }

    function parseComparison() {
      var left = parseUnary();
      var t = peek();
      if (t && t.type === "op" && ["==", "!=", ">=", "<=", ">", "<"].indexOf(t.value) !== -1) {
        nextTok();
        var right = parseUnary();
        switch (t.value) {
          case "==": return left == right; // eslint-disable-line eqeqeq
          case "!=": return left != right; // eslint-disable-line eqeqeq
          case ">=": return left >= right;
          case "<=": return left <= right;
          case ">": return left > right;
          case "<": return left < right;
        }
      }
      return left;
    }

    function parseUnary() {
      var t = peek();
      if (t && t.type === "op" && t.value === "!") {
        nextTok();
        return !parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary() {
      var t = nextTok();
      if (!t) fail("unexpected end");
      if (t.type === "literal") return t.value;
      if (t.type === "identifier") {
        return Object.prototype.hasOwnProperty.call(variables, t.value)
          ? variables[t.value]
          : undefined;
      }
      if (t.type === "op" && t.value === "(") {
        var v = parseOr();
        var closing = nextTok();
        if (!closing || closing.value !== ")") fail("expected ')'");
        return v;
      }
      if (t.type === "op" && t.value === "-") return -parsePrimary();
      fail("unexpected token '" + t.value + "'");
    }

    var result = parseOr();
    if (pos !== tokens.length) fail("unexpected trailing tokens");
    return Boolean(result);
  }

  function evalCondition(condition) {
    try {
      return evaluateCondition(condition, state.variables);
    } catch (e) {
      throw new Error("TINE: invalid condition " + JSON.stringify(condition) + " — " + e.message);
    }
  }

  // ---------------------------------------------------------------- audio
  function createAudio(src) {
    if (state.options.audioFactory) return state.options.audioFactory(src);
    if (typeof global.Audio !== "function") return null;
    try { return new global.Audio(src); } catch (e) { return null; }
  }

  function stopMusic() {
    if (state.music) {
      try { state.music.pause(); } catch (e) { /* ignore */ }
      state.music = null;
    }
    state.stage.music = null;
  }

  function applyMusic(spec) {
    if (spec === undefined) return;
    if (spec === null) { stopMusic(); return; }
    var normalized = typeof spec === "string" ? { src: spec } : spec;
    if (!normalized || typeof normalized.src !== "string" || !normalized.src) {
      throw new Error("TINE: music must be a src string or { src, volume, loop }");
    }
    var volume = normalized.volume !== undefined ? normalized.volume : state.options.musicVolume;
    if (state.music && state.stage.music && state.stage.music.src === normalized.src) {
      state.music.volume = clampVolume(volume);
      return;
    }
    stopMusic();
    var audio = createAudio(normalized.src);
    if (!audio) return;
    audio.src = normalized.src;
    audio.loop = normalized.loop !== undefined ? Boolean(normalized.loop) : true;
    audio.volume = clampVolume(volume);
    playSafe(audio);
    state.music = audio;
    state.stage.music = {
      src: normalized.src,
      volume: audio.volume,
      loop: audio.loop,
    };
  }

  function playSafe(audio) {
    try {
      var p = audio.play();
      if (p && typeof p.catch === "function") p.catch(function () { /* autoplay policy */ });
    } catch (e) { /* ignore */ }
  }

  function playSfx(spec) {
    if (spec === undefined || spec === null) return;
    var normalized = typeof spec === "string" ? { src: spec } : spec;
    if (!normalized || typeof normalized.src !== "string" || !normalized.src) {
      throw new Error("TINE: sfx must be a src string or { src, volume }");
    }
    var audio = createAudio(normalized.src);
    if (!audio) return;
    audio.src = normalized.src;
    audio.volume = clampVolume(
      normalized.volume !== undefined ? normalized.volume : state.options.sfxVolume
    );
    playSafe(audio);
  }

  function clampVolume(v) {
    var n = Number(v);
    if (isNaN(n)) return 1;
    return Math.min(1, Math.max(0, n));
  }

  // ---------------------------------------------------------------- stage
  function applyStageFields(node) {
    if (node.background !== undefined) {
      state.stage.background = node.background || null;
      renderBackground();
    }
    if (node.characters !== undefined) {
      state.stage.characters = Array.isArray(node.characters) ? node.characters.slice() : [];
      renderCharacters();
    }
    if (node.music !== undefined) applyMusic(node.music);
    if (node.sfx !== undefined) playSfx(node.sfx);
  }

  function renderBackground() {
    var el = elOf("background");
    if (!el) return;
    el.style.backgroundImage = state.stage.background
      ? 'url("' + state.stage.background + '")'
      : "";
    if (state.options.transitionMs > 0 && el.classList) {
      el.classList.add("tine-transitioning");
      var target = el;
      global.setTimeout(function () {
        if (target.classList) target.classList.remove("tine-transitioning");
      }, state.options.transitionMs);
    }
  }

  function renderCharacters() {
    var container = elOf("characters");
    if (!container) return;
    clearChildren(container);
    var d = doc();
    if (!d) return;
    state.stage.characters.forEach(function (character) {
      if (!character || typeof character !== "object") return;
      var img = d.createElement("img");
      var position = character.position || "center";
      img.className = "tine-character tine-character--" + position;
      img.src = character.sprite || character.image || character.src || "";
      img.alt = character.id || character.name || "";
      img.setAttribute("data-character-id", character.id || "");
      img.setAttribute("data-expression", character.expression || "");
      container.appendChild(img);
    });
  }

  function renderSpeaker(name) {
    var el = elOf("speaker");
    if (!el) return;
    el.textContent = name || "";
    el.style.display = name ? "" : "none";
  }

  function hideEnding() {
    var el = elOf("ending");
    if (el) el.style.display = "none";
  }

  // --------------------------------------------------------------- typing
  function stopTyping() {
    if (state.typing.timer !== null) {
      global.clearInterval(state.typing.timer);
      state.typing.timer = null;
    }
    state.typing.active = false;
  }

  function completeTyping() {
    if (!state.typing.active) return;
    stopTyping();
    var el = elOf("text");
    if (el) el.textContent = state.typing.full;
  }

  function startTyping(fullText) {
    var el = elOf("text");
    if (!el) return;
    var speed = state.options.textSpeed;
    if (!speed || speed <= 0 || !fullText) {
      el.textContent = fullText || "";
      return;
    }
    state.typing.active = true;
    state.typing.full = fullText;
    state.typing.shown = 0;
    el.textContent = "";
    state.typing.timer = global.setInterval(function () {
      state.typing.shown += 1;
      el.textContent = fullText.slice(0, state.typing.shown);
      if (state.typing.shown >= fullText.length) stopTyping();
    }, speed);
  }

  // ------------------------------------------------------------- navigation
  function applySet(set) {
    if (!set) return;
    Object.keys(set).forEach(function (key) {
      state.variables[key] = set[key];
    });
  }

  function nodeOrThrow(id) {
    var node = state.story.nodes[id];
    if (!node) {
      throw new Error(
        'TINE: node "' + id + '" not found in story (referenced from "' + state.currentId + '")'
      );
    }
    return node;
  }

  function gotoNode(id, opts) {
    opts = opts || {};
    var autoSteps = 0;
    var currentId = id;
    while (true) {
      var node = nodeOrThrow(currentId);
      state.currentId = currentId;
      state.ended = false;

      if (!opts.skipSet) applySet(node.set);

      if (node.if !== undefined && !evalCondition(node.if)) {
        if (node.type === "choice" || node.type === "end") {
          // Choice/end nodes are not skipped by conditions; options carry
          // their own `if`. Treat other node types as skippable.
        } else if (node.next) {
          currentId = node.next;
          if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + currentId + "\")");
          continue;
        }
      }

      applyStageFields(node);

      switch (node.type || "dialogue") {
        case "dialogue": {
          renderDialogue(node);
          return;
        }
        case "choice": {
          renderChoice(node);
          return;
        }
        case "if": {
          var branch = evalCondition(node.condition);
          var target = branch ? (node.then !== undefined ? node.then : node.true)
                              : (node.else !== undefined ? node.else : node.false);
          if (!target) {
            throw new Error('TINE: "if" node "' + currentId + '" needs both branches (then/else)');
          }
          currentId = target;
          if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + currentId + "\")");
          continue;
        }
        case "set":
        case "jump": {
          if (!node.next) throw new Error('TINE: "' + node.type + '" node "' + currentId + '" needs a "next" node');
          currentId = node.next;
          if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + currentId + "\")");
          continue;
        }
        case "end": {
          renderEnd(node);
          return;
        }
        default:
          throw new Error(
            'TINE: unknown node type "' + node.type + '" at "' + currentId +
            '" (expected dialogue, choice, if, set, jump or end)'
          );
      }
    }
  }

  function renderDialogue(node) {
    stopTyping();
    clearChildren(elOf("choices"));
    renderSpeaker(node.character);
    startTyping(node.text || "");
  }

  function renderChoice(node) {
    stopTyping();
    renderSpeaker("");
    var textEl = elOf("text");
    if (textEl) textEl.textContent = node.text || "";
    var container = elOf("choices");
    if (!container) {
      throw new Error('TINE: choice node "' + state.currentId + '" needs a choices container (options.selectors.choices)');
    }
    clearChildren(container);
    var d = doc();
    var available = (node.options || []).filter(function (option) {
      return option.if === undefined || evalCondition(option.if);
    });
    if (available.length === 0) {
      throw new Error('TINE: choice node "' + state.currentId + '" has no available options');
    }
    available.forEach(function (option) {
      var button = d.createElement("button");
      button.className = "tine-choice";
      button.textContent = option.text;
      button.addEventListener("click", function () {
        chooseOption(option);
      });
      container.appendChild(button);
    });
  }

  function chooseOption(option) {
    if (!option.next) throw new Error("TINE: choice option needs a \"next\" node");
    applySet(option.set);
    applyStageFields(option);
    gotoNode(option.next);
  }

  function renderEnd(node) {
    stopTyping();
    state.ended = true;
    state.ending = node.ending !== undefined ? node.ending : state.currentId;
    clearChildren(elOf("choices"));
    renderSpeaker(node.character);
    var textEl = elOf("text");
    if (textEl) {
      textEl.textContent = node.text || state.options.endText || "Fim.";
    }
    var endingEl = elOf("ending");
    if (endingEl) endingEl.style.display = "flex";
  }

  // ------------------------------------------------------------------ API
  function validateStory(story) {
    if (!story || typeof story !== "object") {
      throw new Error("TINE.start: story must be an object like { start, nodes }");
    }
    if (typeof story.start !== "string" || !story.start) {
      throw new Error("TINE.start: story.start must be the id of the first node");
    }
    if (!story.nodes || typeof story.nodes !== "object") {
      throw new Error("TINE.start: story.nodes must be an object keyed by node id");
    }
    if (!Object.prototype.hasOwnProperty.call(story.nodes, story.start)) {
      throw new Error('TINE.start: start node "' + story.start + '" does not exist in story.nodes');
    }
  }

  var TINE = {
    start: function (story, options) {
      validateStory(story);
      options = options || {};

      if (state) {
        stopTyping();
        stopMusic();
      }

      var selectors = {};
      var key;
      for (key in DEFAULT_SELECTORS) selectors[key] = DEFAULT_SELECTORS[key];
      if (options.selectors) {
        for (key in options.selectors) selectors[key] = options.selectors[key];
      }

      state = {
        story: story,
        options: {
          textSpeed: options.textSpeed !== undefined ? options.textSpeed : 30,
          musicVolume: options.musicVolume !== undefined ? options.musicVolume : 0.6,
          sfxVolume: options.sfxVolume !== undefined ? options.sfxVolume : 0.8,
          transitionMs: options.transitionMs !== undefined ? options.transitionMs : 400,
          endText: options.endText,
          audioFactory: options.audioFactory,
        },
        selectors: selectors,
        storage: resolveStorage(options),
        variables: {},
        currentId: null,
        ended: false,
        ending: null,
        stage: { background: null, characters: [], music: null },
        music: null,
        typing: { active: false, full: "", shown: 0, timer: null },
      };

      var dialogueBox = elOf("dialogueBox");
      if (dialogueBox && !dialogueBox._tineBound) {
        dialogueBox._tineBound = true;
        dialogueBox.addEventListener("click", function () { TINE.next(); });
      }

      hideEnding();
      renderBackground();
      renderCharacters();
      gotoNode(story.start);
      return TINE;
    },

    next: function () {
      if (!state) throw new Error("TINE.next: call TINE.start(story, options) first");
      if (state.ended) return;
      if (state.typing.active) {
        completeTyping();
        return;
      }
      var node = state.story.nodes[state.currentId];
      if (!node) return;
      if ((node.type || "dialogue") === "dialogue") {
        if (!node.next) return;
        gotoNode(node.next);
      }
      // choice nodes advance only through a selection.
    },

    restart: function () {
      if (!state) throw new Error("TINE.restart: call TINE.start(story, options) first");
      stopTyping();
      stopMusic();
      state.variables = {};
      state.stage = { background: null, characters: [], music: null };
      state.ended = false;
      state.ending = null;
      hideEnding();
      renderBackground();
      renderCharacters();
      gotoNode(state.story.start);
    },

    current: function () {
      return state ? state.currentId : null;
    },

    getVariable: function (name) {
      if (!state) throw new Error("TINE.getVariable: call TINE.start(story, options) first");
      return state.variables[name];
    },

    setVariable: function (name, value) {
      if (!state) throw new Error("TINE.setVariable: call TINE.start(story, options) first");
      state.variables[name] = value;
    },

    setMusicVolume: function (volume) {
      if (!state) return;
      state.options.musicVolume = clampVolume(volume);
      if (state.music) state.music.volume = state.options.musicVolume;
      if (state.stage.music) state.stage.music.volume = state.options.musicVolume;
    },

    setSfxVolume: function (volume) {
      if (!state) return;
      state.options.sfxVolume = clampVolume(volume);
    },

    stopMusic: function () {
      if (!state) return;
      stopMusic();
    },

    save: function (slot) {
      if (!state) throw new Error("TINE.save: call TINE.start(story, options) first");
      var payload = {
        version: 1,
        nodeId: state.currentId,
        variables: JSON.parse(JSON.stringify(state.variables)),
        stage: {
          background: state.stage.background,
          characters: JSON.parse(JSON.stringify(state.stage.characters)),
          music: state.stage.music ? JSON.parse(JSON.stringify(state.stage.music)) : null,
        },
        savedAt: new Date().toISOString(),
      };
      state.storage.setItem(SAVE_PREFIX + String(slot), JSON.stringify(payload));
      return true;
    },

    load: function (slot) {
      if (!state) throw new Error("TINE.load: call TINE.start(story, options) first");
      var raw = state.storage.getItem(SAVE_PREFIX + String(slot));
      if (!raw) return false;
      var data;
      try { data = JSON.parse(raw); } catch (e) { return false; }
      if (!data || typeof data.nodeId !== "string" || !state.story.nodes[data.nodeId]) return false;

      stopTyping();
      stopMusic();
      state.variables = data.variables && typeof data.variables === "object" ? data.variables : {};
      state.stage = {
        background: data.stage && data.stage.background !== undefined ? data.stage.background : null,
        characters: data.stage && Array.isArray(data.stage.characters) ? data.stage.characters : [],
        music: null,
      };
      state.ended = false;
      state.ending = null;
      hideEnding();
      renderBackground();
      renderCharacters();
      if (data.stage && data.stage.music) applyMusic(data.stage.music);
      // The saved node was already entered when saved; don't re-apply its set.
      gotoNode(data.nodeId, { skipSet: true });
      return true;
    },

    hasSave: function (slot) {
      if (!state) return false;
      return Boolean(state.storage.getItem(SAVE_PREFIX + String(slot)));
    },

    deleteSave: function (slot) {
      if (!state) return false;
      state.storage.removeItem(SAVE_PREFIX + String(slot));
      return true;
    },
  };

  global.TINE = TINE;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = TINE;
  }
})(typeof window !== "undefined" ? window : globalThis);
