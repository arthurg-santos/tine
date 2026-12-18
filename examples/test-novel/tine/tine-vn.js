/*
 * TINE VN Runtime — narrative player for Visual Novels built with TINE.
 *
 * Load order in index.html:
 *   1. tine/tine-vn.js  (this file, exposes the global `TINE`)
 *   2. definitions.js   (sets window.novelDefinitions, the resource catalog)
 *   3. story.js         (sets window.novelStory)
 *   4. script.js        (calls TINE.start(story, { definitions, ... }))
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
    cg: "#tine-cg",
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

  // ---------------------------------------------------------- definitions
  // window.novelDefinitions (definitions.js) is a catalog: characters with
  // named expressions, backgrounds, music, sounds and CGs, all addressed
  // by id in story.js. Explicit paths (containing "/" or a file extension)
  // keep working for compatibility with older stories.
  function warn(message) {
    var nodeId = state ? state.currentId : null;
    if (state) state.warnings.push({ message: message, node: nodeId });
    var text = "TINE Warning: " + message;
    if (nodeId) text += "\nNode: " + nodeId;
    if (global.console && typeof global.console.warn === "function") {
      global.console.warn(text);
    }
  }

  function isPathLike(value) {
    return (
      typeof value === "string" &&
      (value.indexOf("/") !== -1 ||
        value.indexOf("\\") !== -1 ||
        /\.(png|jpe?g|gif|webp|svg|mp3|ogg|wav|m4a|flac)$/i.test(value))
    );
  }

  function checkPathValidity(path) {
    if (
      path.indexOf("://") !== -1 ||
      path.charAt(0) === "/" ||
      path.split("/").indexOf("..") !== -1
    ) {
      warn('Invalid asset path "' + path + '" (paths must be relative and stay inside the project)');
    }
  }

  // Resolve a story reference against a definitions section. Unknown ids
  // warn and fall back to the raw value; explicit paths pass through.
  function resolveResource(section, value, label) {
    if (value === null || value === undefined) return null;
    if (typeof value !== "string") {
      warn(label + " reference must be a string id or path, got " + typeof value);
      return null;
    }
    var table = state.definitions ? state.definitions[section] : null;
    if (table && Object.prototype.hasOwnProperty.call(table, value)) {
      var resolved = table[value];
      if (typeof resolved === "string") checkPathValidity(resolved);
      return resolved;
    }
    if (isPathLike(value)) {
      checkPathValidity(value);
      return value;
    }
    warn('Unknown ' + label + ' "' + value + '" (not in definitions.' + section + ")");
    return value;
  }

  // Strict variant for the public getters: clear error instead of fallback.
  function resolveResourceStrict(section, value, label) {
    if (typeof value !== "string" || !value) {
      throw new Error("TINE: " + label + " id must be a non-empty string");
    }
    var table = state.definitions ? state.definitions[section] : null;
    if (table && Object.prototype.hasOwnProperty.call(table, value)) {
      return table[value];
    }
    if (isPathLike(value)) return value;
    throw new Error('TINE: unknown ' + label + ' "' + value + '" (not in definitions.' + section + ")");
  }

  function characterDef(id) {
    if (!state.definitions || !state.definitions.characters) return null;
    var def = state.definitions.characters[id];
    return def && typeof def === "object" ? def : null;
  }

  function resolveExpressionSprite(characterId, expressionId, def) {
    if (!def) return { sprite: "", expression: expressionId || "" };
    var expressions = def.expressions || {};
    var wanted = expressionId || def.defaultExpression || "";
    if (wanted && Object.prototype.hasOwnProperty.call(expressions, wanted)) {
      checkPathValidity(expressions[wanted]);
      return { sprite: expressions[wanted], expression: wanted };
    }
    if (wanted) {
      warn('Character "' + characterId + '" references an unknown expression "' + wanted + '"');
    }
    var fallback = def.defaultExpression || "";
    if (fallback && Object.prototype.hasOwnProperty.call(expressions, fallback)) {
      return { sprite: expressions[fallback], expression: fallback };
    }
    var first = Object.keys(expressions)[0] || "";
    return {
      sprite: first ? expressions[first] : "",
      expression: first,
    };
  }

  // Built-in horizontal slots, left to right. The runtime emits the class
  // `tine-character--<position>`; the theme CSS anchors each slot. Custom
  // position names work too — add a matching CSS class in your theme.
  var CHARACTER_POSITIONS = [
    "far-left", "left", "center-left", "center",
    "center-right", "right", "far-right",
  ];
  // Order used when a character is shown without an explicit position:
  // center first (single-character scenes), then outward, so simultaneous
  // characters spread instead of stacking on the same spot.
  var AUTO_POSITION_ORDER = [
    "center", "center-left", "center-right", "left", "right",
    "far-left", "far-right",
  ];

  function normalizePosition(requested, taken) {
    if (requested === undefined || requested === null || requested === "") {
      var used = taken || new Set();
      for (var i = 0; i < AUTO_POSITION_ORDER.length; i++) {
        if (!used.has(AUTO_POSITION_ORDER[i])) return AUTO_POSITION_ORDER[i];
      }
      return "center";
    }
    if (typeof requested !== "string") {
      warn("Character position must be a string, got " + typeof requested);
      return "center";
    }
    return requested;
  }

  // Normalize "mika", {id} , {character} or legacy {sprite} entries into a
  // stage record {id, name, position, sprite, expression}. `taken` (a Set
  // of positions already in use) drives auto-allocation when the entry
  // carries no explicit position.
  function resolveCharacterEntry(entry, taken) {
    if (typeof entry === "string") entry = { id: entry };
    if (!entry || typeof entry !== "object") return null;
    var id = entry.id || entry.character || "";
    var def = id ? characterDef(id) : null;
    var resolved;
    if (entry.sprite || entry.image || entry.src) {
      var sprite = entry.sprite || entry.image || entry.src;
      checkPathValidity(sprite);
      resolved = { sprite: sprite, expression: entry.expression || "" };
    } else if (def) {
      resolved = resolveExpressionSprite(id, entry.expression, def);
    } else {
      if (
        id &&
        state.definitions.characters &&
        Object.keys(state.definitions.characters).length > 0
      ) {
        warn('Unknown character "' + id + '" (not in definitions.characters)');
      }
      resolved = { sprite: "", expression: entry.expression || "" };
    }
    var position = normalizePosition(entry.position, taken);
    var used = taken || new Set();
    used.add(position);
    return {
      id: id,
      name: def && def.name ? def.name : id,
      position: position,
      sprite: resolved.sprite,
      expression: resolved.expression,
    };
  }

  function resolveSpeakerName(character) {
    if (!character) return "";
    var def = characterDef(character);
    if (def && def.name) return def.name;
    if (
      state.definitions.characters &&
      Object.keys(state.definitions.characters).length > 0 &&
      typeof character === "string" &&
      character.indexOf(" ") === -1 &&
      character.indexOf("/") === -1
    ) {
      warn('Unknown character "' + character + '" (not in definitions.characters)');
    }
    return String(character);
  }

  // ---------------------------------------------------------------- audio
  function createAudio(src) {
    if (state.options.audioFactory) return state.options.audioFactory(src);
    if (typeof global.Audio !== "function") return null;
    try { return new global.Audio(src); } catch (e) { return null; }
  }

  function stopMusic() {
    // Invalidate any in-flight blob load for the previous track.
    state.musicToken = (state.musicToken || 0) + 1;
    if (state.music) {
      try { state.music.pause(); } catch (e) { /* ignore */ }
      if (state.pendingMusic && state.pendingMusic.audio === state.music) {
        state.pendingMusic = null;
      }
      state.music = null;
    }
    if (state.musicObjectUrl && global.URL && global.URL.revokeObjectURL) {
      try { global.URL.revokeObjectURL(state.musicObjectUrl); } catch (e) { /* ignore */ }
      state.musicObjectUrl = null;
    }
    state.stage.music = null;
  }

  // Media elements fed directly from the desktop app's custom asset
  // protocol (tauri://...) fail in WebKitGTK with MEDIA_ERR_SRC_NOT_SUPPORTED
  // even though the same file loads fine over http(s) or file://. Fetching
  // the bytes and playing a Blob URL sidesteps the streaming protocol and
  // works everywhere; if fetch itself fails (e.g. plain file:// pages in
  // some browsers) we fall back to direct playback. Results are cached
  // per path. A custom audioFactory bypasses this entirely (embeddings
  // and tests control loading themselves).
  function loadPlayableSrc(src, label) {
    if (
      state.options.audioFactory ||
      typeof global.fetch !== "function" ||
      !global.URL ||
      typeof global.URL.createObjectURL !== "function"
    ) {
      return Promise.resolve(src);
    }
    if (!state.audioUrlCache) state.audioUrlCache = new Map();
    if (state.audioUrlCache.has(src)) return state.audioUrlCache.get(src);
    if (global.console) {
      console.log('[TINE] ' + label + ' loading file: "' + src + '" (fetch)');
    }
    var promise = global
      .fetch(src)
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.blob();
      })
      .then(function (blob) {
        if (global.console) {
          console.log(
            '[TINE] ' + label + ' fetched: "' + src + '" (' + blob.size + " bytes)"
          );
        }
        return global.URL.createObjectURL(blob);
      })
      .catch(function (err) {
        var detail = err && err.message ? err.message : String(err);
        if (global.console) {
          console.error(
            '[TINE] ' + label + ' fetch failed for "' + src + '": ' + detail +
              " — falling back to direct playback"
          );
        }
        warn(label + ' fetch failed for "' + src + '": ' + detail + " (falling back to direct playback)");
        return src;
      });
    state.audioUrlCache.set(src, promise);
    return promise;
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
    var token = state.musicToken;
    var src = normalized.src;
    var loop = normalized.loop !== undefined ? Boolean(normalized.loop) : true;
    if (global.console) {
      console.log(
        '[TINE] Music found: "' + src +
          '" (volume ' + clampVolume(volume) + ", loop " + loop + ")"
      );
    }
    var startWith = function (playableSrc) {
      if (token !== state.musicToken) {
        // Superseded by a newer track/stop while loading.
        if (playableSrc !== src && global.URL && global.URL.revokeObjectURL) {
          try { global.URL.revokeObjectURL(playableSrc); } catch (e) { /* ignore */ }
        }
        return;
      }
      var audio = createAudio(src);
      if (!audio) {
        if (global.console) console.error('[TINE] Music unavailable (no Audio support): "' + src + '"');
        warn('Music "' + src + '" could not be created (no Audio support in this WebView)');
        return;
      }
      audio.src = playableSrc;
      audio.loop = loop;
      audio.volume = clampVolume(volume);
      if (playableSrc !== src) state.musicObjectUrl = playableSrc;
      attachAudioLogs(audio, src, "Music");
      state.music = audio;
      tryPlay(audio, src, "Music");
      state.stage.music = {
        src: src,
        volume: audio.volume,
        loop: audio.loop,
      };
    };
    if (state.options.audioFactory) {
      startWith(src);
    } else {
      loadPlayableSrc(src, "Music").then(startWith);
    }
  }

  var MEDIA_ERROR_NAMES = {
    1: "MEDIA_ERR_ABORTED",
    2: "MEDIA_ERR_NETWORK",
    3: "MEDIA_ERR_DECODE",
    4: "MEDIA_ERR_SRC_NOT_SUPPORTED",
  };

  function attachAudioLogs(audio, src, label) {
    if (!audio || typeof audio.addEventListener !== "function") return;
    audio.addEventListener("canplay", function () {
      if (global.console) console.log('[TINE] ' + label + ' loaded: "' + src + '"');
    });
    audio.addEventListener("error", function () {
      var detail = "unknown error";
      if (audio.error && audio.error.code) {
        detail = (MEDIA_ERROR_NAMES[audio.error.code] || "MEDIA_ERR_" + audio.error.code) +
          " (code " + audio.error.code + ")";
      }
      if (global.console) {
        console.error('[TINE] ' + label + ' failed to load "' + src + '": ' + detail);
      }
      warn(label + ' failed to load "' + src + '": ' + detail);
    });
  }

  // Play, but never silently: resolutions log "playing", rejections log
  // the reason and park music as pending so the first user gesture
  // (click/key/touch) retries it — WebViews commonly refuse audible
  // autoplay before any interaction.
  function tryPlay(audio, src, label) {
    var result;
    try {
      result = audio.play();
    } catch (e) {
      audioPlayFailed(audio, src, label, e);
      return;
    }
    if (result && typeof result.then === "function") {
      result.then(
        function () {
          if (state.pendingMusic && state.pendingMusic.audio === audio) {
            state.pendingMusic = null;
          }
          if (global.console) console.log('[TINE] ' + label + ' playing: "' + src + '"');
        },
        function (e) { audioPlayFailed(audio, src, label, e); }
      );
    } else {
      if (global.console) console.log('[TINE] ' + label + ' playing: "' + src + '"');
    }
  }

  function audioPlayFailed(audio, src, label, err) {
    var name = err && err.name ? err.name : "Error";
    var message = err && err.message ? err.message : String(err);
    if (global.console) {
      console.error(
        '[TINE] ' + label + ' playback failed for "' + src + '": ' + name + ": " + message
      );
    }
    warn(label + ' playback failed for "' + src + '": ' + name + ": " + message);
    if (label === "Music") {
      state.pendingMusic = { audio: audio, src: src };
      bindAudioUnlock();
    }
  }

  function bindAudioUnlock() {
    if (!state || state.audioUnlockBound) return;
    var target = null;
    var d = doc();
    if (d && typeof d.addEventListener === "function") target = d;
    else if (typeof global.addEventListener === "function") target = global;
    if (!target) return;
    state.audioUnlockBound = true;
    var events = ["pointerdown", "keydown", "touchstart", "click"];
    events.forEach(function (eventName) {
      target.addEventListener(eventName, function () {
        var pending = state && state.pendingMusic;
        if (!pending || state.music !== pending.audio) return;
        state.pendingMusic = null; // de-duplicates multiple unlock listeners
        if (global.console) {
          console.log('[TINE] Retrying music playback after user interaction: "' + pending.src + '"');
        }
        tryPlay(pending.audio, pending.src, "Music");
      });
    });
  }

  function playSfx(spec) {
    if (spec === undefined || spec === null) return;
    var normalized = typeof spec === "string" ? { src: spec } : spec;
    if (!normalized || typeof normalized.src !== "string" || !normalized.src) {
      throw new Error("TINE: sfx must be a src string or { src, volume }");
    }
    var src = normalized.src;
    var volume = clampVolume(
      normalized.volume !== undefined ? normalized.volume : state.options.sfxVolume
    );
    if (global.console) {
      console.log('[TINE] Sound effect found: "' + src + '" (volume ' + volume + ")");
    }
    var playWith = function (playableSrc) {
      var audio = createAudio(src);
      if (!audio) {
        if (global.console) console.error('[TINE] Sound effect unavailable (no Audio support): "' + src + '"');
        warn('Sound effect "' + src + '" could not be created (no Audio support in this WebView)');
        return;
      }
      audio.src = playableSrc;
      audio.volume = volume;
      attachAudioLogs(audio, src, "Sound effect");
      tryPlay(audio, src, "Sound effect");
    };
    if (state.options.audioFactory) {
      playWith(src);
    } else {
      loadPlayableSrc(src, "Sound effect").then(playWith);
    }
  }

  function clampVolume(v) {
    var n = Number(v);
    if (isNaN(n)) return 1;
    return Math.min(1, Math.max(0, n));
  }

  // ---------------------------------------------------------------- stage
  function applyStageFields(node) {
    if (node.background !== undefined) {
      state.stage.background = node.background
        ? resolveResource("backgrounds", node.background, "background")
        : null;
      renderBackground();
    }
    if (node.characters !== undefined) {
      var entries = Array.isArray(node.characters) ? node.characters : [];
      var taken = new Set();
      state.stage.characters = entries
        .map(function (entry) { return resolveCharacterEntry(entry, taken); })
        .filter(function (entry) { return entry !== null; });
      renderCharacters();
    }
    if (node.music !== undefined) applyMusic(resolveMusicSpec(node.music));
    if (node.sfx !== undefined) playSfx(resolveSfxSpec(node.sfx));
    if (node.cg !== undefined) {
      if (node.cg === null || node.cg === "") hideCG();
      else showCG(node.cg);
    }
  }

  function resolveMusicSpec(spec) {
    if (spec === null || spec === undefined) return spec;
    if (typeof spec === "string") return resolveResource("music", spec, "music");
    if (typeof spec === "object" && spec.src) {
      var copy = {};
      Object.keys(spec).forEach(function (k) { copy[k] = spec[k]; });
      copy.src = resolveResource("music", spec.src, "music");
      return copy;
    }
    return spec;
  }

  function resolveSfxSpec(spec) {
    if (spec === null || spec === undefined) return spec;
    if (typeof spec === "string") return resolveResource("sounds", spec, "sound");
    if (typeof spec === "object" && spec.src) {
      var copy = {};
      Object.keys(spec).forEach(function (k) { copy[k] = spec[k]; });
      copy.src = resolveResource("sounds", spec.src, "sound");
      return copy;
    }
    return spec;
  }

  function renderBackground() {
    var el = elOf("background");
    if (!el) return;
    el.style.backgroundImage = state.stage.background
      ? 'url("' + state.stage.background + '")'
      : "";
  }

  // ---------------------------------------------------------- transitions
  // Backgrounds: per-node `transition` (string or {type, duration}) or the
  // start-level `options.transition` default. Types: "none" (instant
  // swap), "fade" (darken, swap, reveal) and "dissolve" (crossfade).
  // Characters (see below) use their own vocabulary on the same
  // `transition` field: "instant", "fade", "slide-left", "slide-right",
  // "slide-up", "slide-down". Duration defaults to options.transitionMs.
  // Invalid values warn and behave as instant; prefers-reduced-motion
  // forces instant everywhere.
  var TRANSITION_TYPES = ["none", "fade", "dissolve"];
  var CHARACTER_TRANSITION_TYPES = [
    "instant", "fade", "slide-left", "slide-right", "slide-up", "slide-down",
  ];

  function reducedMotion() {
    return (
      typeof global.matchMedia === "function" &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function resolveTransition(owner) {
    var spec = owner && owner.transition !== undefined ? owner.transition : state.options.transition;
    if (spec === undefined || spec === null) return null;
    var type;
    var duration = state.options.transitionMs;
    if (typeof spec === "string") {
      type = spec;
    } else if (typeof spec === "object") {
      type = spec.type;
      if (spec.duration !== undefined) {
        var n = Number(spec.duration);
        if (isNaN(n) || n < 0) {
          warn('Invalid transition duration "' + spec.duration + '" (using default)');
        } else {
          duration = n;
        }
      }
    } else {
      warn("Invalid transition value (expected a string or {type, duration})");
      return null;
    }
    if (TRANSITION_TYPES.indexOf(type) === -1) {
      // Character-only types are not a scene transition; stay silent here
      // and let the character animator handle (or warn about) them.
      if (CHARACTER_TRANSITION_TYPES.indexOf(type) !== -1) return null;
      warn(
        'Unknown transition type "' + type + '" (expected "none", "fade" or "dissolve")'
      );
      return null;
    }
    if (type === "none" || duration <= 0 || reducedMotion()) return null;
    return { type: type, duration: duration };
  }

  function resolvedBackgroundOf(owner) {
    if (!owner.background) return null;
    return resolveResource("backgrounds", owner.background, "background");
  }

  // If `owner` asks for a background change with a real transition, run it
  // and invoke `done` afterwards (the background is already swapped by
  // then, so the caller can simply continue). Returns true when deferred.
  // Characters are never touched: they stay on stage throughout.
  function maybeTransition(owner, done) {
    if (!owner || owner.background === undefined) return false;
    var transition = resolveTransition(owner);
    if (!transition) return false;
    var target = resolvedBackgroundOf(owner);
    // resolveResource above already warned for unknown ids on this pass;
    // the caller's applyStageFields resolves again to the same value.
    if (target === state.stage.background) return false;
    performTransition(target, transition, done);
    return true;
  }

  function performTransition(target, transition, done) {
    var el = elOf("background");
    var d = doc();
    function swapNow() {
      state.stage.background = target;
      renderBackground();
    }
    if (!el || !d) {
      swapNow();
      done();
      return;
    }
    if (transition.type === "fade") {
      var half = Math.max(1, Math.round(transition.duration / 2));
      el.style.transitionDuration = half + "ms";
      if (el.classList) el.classList.add("tine-fade-out");
      global.setTimeout(function () {
        swapNow();
        if (el.classList) el.classList.remove("tine-fade-out");
        global.setTimeout(function () {
          el.style.transitionDuration = "";
          done();
        }, half);
      }, half);
      return;
    }
    // dissolve: fade a new layer in over the current background, then
    // promote it to the base layer and drop it.
    var layer = d.createElement("div");
    layer.className = "tine-background-layer";
    layer.style.backgroundImage = target ? 'url("' + target + '")' : "";
    layer.style.transitionDuration = transition.duration + "ms";
    layer.style.opacity = "0";
    el.appendChild(layer);
    global.setTimeout(function () {
      layer.style.opacity = "1";
      global.setTimeout(function () {
        swapNow();
        try { el.removeChild(layer); } catch (e) { /* already gone */ }
        done();
      }, transition.duration);
    }, 0);
  }

  function charElementId(el) {
    if (el.getAttribute) return el.getAttribute("data-character-id") || "";
    if (el.attributes) return el.attributes["data-character-id"] || "";
    return "";
  }

  // Reconcile the stage DOM with state.stage.characters: elements are
  // keyed by character id, so expression swaps and unrelated re-renders
  // reuse the same <img> (no animation restart for other characters).
  // Returns a map of id -> element.
  function renderCharacters() {
    var container = elOf("characters");
    var byId = {};
    if (!container) return byId;
    var d = doc();
    if (!d) return byId;

    var wanted = {};
    state.stage.characters.forEach(function (character) {
      if (character && character.id) wanted[character.id] = true;
    });
    var existing = container.children
      ? Array.prototype.slice.call(container.children)
      : [];
    existing.forEach(function (el) {
      var id = charElementId(el);
      if (id && wanted[id] && !byId[id]) {
        byId[id] = el;
      } else {
        try { container.removeChild(el); } catch (e) { /* already gone */ }
      }
    });

    state.stage.characters.forEach(function (character) {
      if (!character || typeof character !== "object") return;
      var id = character.id || "";
      var img = id ? byId[id] : null;
      if (!img) {
        img = d.createElement("img");
        container.appendChild(img);
        if (id) byId[id] = img;
      }
      var position = character.position || "center";
      img.className = "tine-character tine-character--" + position;
      img.src = character.sprite || "";
      img.alt = character.name || character.id || "";
      img.setAttribute("data-character-id", id);
      img.setAttribute("data-expression", character.expression || "");
    });
    return byId;
  }

  function findCharacterElement(id) {
    var container = elOf("characters");
    if (!container || !container.children) return null;
    for (var i = 0; i < container.children.length; i++) {
      if (charElementId(container.children[i]) === id) return container.children[i];
    }
    return null;
  }

  // ------------------------------------------------- character transitions
  // Resolved only from the node's own `transition` field (absent keeps the
  // historical instant behavior). Scene-only types ("none", "dissolve")
  // are ignored here; they belong to background transitions.
  function resolveCharacterTransition(owner) {
    var spec = owner ? owner.transition : undefined;
    if (spec === undefined || spec === null) return null;
    var type;
    var duration = state.options.transitionMs;
    if (typeof spec === "string") {
      type = spec;
    } else if (typeof spec === "object") {
      type = spec.type;
      if (spec.duration !== undefined) {
        var n = Number(spec.duration);
        if (isNaN(n) || n < 0) {
          warn('Invalid character transition duration "' + spec.duration + '" (using default)');
        } else {
          duration = n;
        }
      }
    } else {
      warn("Invalid character transition value (expected a string or {type, duration})");
      return null;
    }
    if (type === "instant" || type === "none" || type === "dissolve") return null;
    if (CHARACTER_TRANSITION_TYPES.indexOf(type) === -1) {
      warn(
        'Unknown character transition type "' + type +
          '" (expected "instant", "fade", "slide-left", "slide-right", "slide-up" or "slide-down")'
      );
      return null;
    }
    if (duration <= 0 || reducedMotion()) return null;
    return { type: type, duration: duration };
  }

  function clearCharacterAnimation(el) {
    el.style.transitionProperty = "";
    el.style.transitionDuration = "";
    el.style.translate = "";
    el.style.opacity = "";
  }

  function characterAnimState(type, phase) {
    // phase "from" is the entering offset (or exiting end state for
    // hides); slides travel 240px horizontally / 56px vertically.
    switch (type) {
      case "fade": return { opacity: phase === "from" ? "0" : "1" };
      case "slide-left": return { translate: (phase === "from" ? "-240px" : "240px") + " 0px" };
      case "slide-right": return { translate: (phase === "from" ? "240px" : "-240px") + " 0px" };
      case "slide-up": return { translate: "0px " + (phase === "from" ? "56px" : "-56px") };
      case "slide-down": return { translate: "0px " + (phase === "from" ? "-56px" : "56px") };
      default: return {};
    }
  }

  function animateCharacterIn(el, transition, done) {
    var from = characterAnimState(transition.type, "from");
    el.style.transitionProperty = "none";
    el.style.transitionDuration = "0ms";
    if (from.opacity !== undefined) el.style.opacity = from.opacity;
    if (from.translate !== undefined) el.style.translate = from.translate;
    global.setTimeout(function () {
      el.style.transitionProperty = transition.type === "fade" ? "opacity" : "translate, opacity";
      el.style.transitionDuration = transition.duration + "ms";
      el.style.opacity = "1";
      el.style.translate = "0px 0px";
      global.setTimeout(function () {
        clearCharacterAnimation(el);
        done();
      }, transition.duration);
    }, 0);
  }

  function animateCharacterOut(el, transition, done) {
    // Exit states: fade/slides out to the side they entered from;
    // slide-up/down continue past the final position (up/down out).
    var exitPhase =
      transition.type === "slide-up" || transition.type === "slide-down" ? "to" : "from";
    var to = characterAnimState(transition.type, exitPhase);
    el.style.transitionProperty = transition.type === "fade" ? "opacity" : "translate, opacity";
    el.style.transitionDuration = transition.duration + "ms";
    if (to.opacity !== undefined) el.style.opacity = to.opacity;
    if (to.translate !== undefined) el.style.translate = to.translate;
    global.setTimeout(function () {
      clearCharacterAnimation(el);
      done();
    }, transition.duration);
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

  function showCG(resource) {
    var container = elOf("cg");
    var src = resolveResource("cg", resource, "CG");
    if (!container) {
      warn('CG "' + resource + '" needs a CG container (options.selectors.cg)');
      return;
    }
    var d = doc();
    clearChildren(container);
    if (d && src) {
      var img = d.createElement("img");
      img.className = "tine-cg-image";
      img.src = src;
      img.alt = "CG";
      container.appendChild(img);
    }
    container.style.display = "block";
  }

  function hideCG() {
    var container = elOf("cg");
    if (!container) return;
    clearChildren(container);
    container.style.display = "none";
  }

  function upsertCharacter(entry, keepPosition) {
    var index = -1;
    state.stage.characters.forEach(function (existing, i) {
      if (existing.id === entry.id) index = i;
    });
    if (index >= 0) {
      if (keepPosition) entry.position = state.stage.characters[index].position;
      state.stage.characters[index] = entry;
    } else {
      state.stage.characters.push(entry);
    }
  }

  // `after` runs once the stage change (and any transition animation)
  // is complete; the caller resumes the story from there.
  function applyCharacterNode(node, after) {
    var action = node.action || "show";
    var id = node.character || node.id || "";
    if (action === "hide") {
      var transition = resolveCharacterTransition(node);
      var leaving = [];
      if (!id) {
        leaving = state.stage.characters.slice();
        state.stage.characters = [];
      } else {
        state.stage.characters = state.stage.characters.filter(function (c) {
          return c.id !== id;
        });
      }
      if (!id) {
        // Hide-all with a transition: animate every leaving element,
        // then reconcile once they are done.
        var allOut = [];
        leaving.forEach(function (c) {
          var el = findCharacterElement(c.id);
          if (el && transition) allOut.push(el);
        });
        if (transition && allOut.length > 0) {
          var pending = allOut.length;
          allOut.forEach(function (el) {
            animateCharacterOut(el, transition, function () {
              pending -= 1;
              if (pending === 0) {
                renderCharacters();
                after();
              }
            });
          });
          return;
        }
        renderCharacters();
        after();
        return;
      }
      var el = findCharacterElement(id);
      if (transition && el) {
        animateCharacterOut(el, transition, function () {
          renderCharacters();
          after();
        });
        return;
      }
      renderCharacters();
      after();
      return;
    }
    if (action === "show" || action === "expression") {
      if (!id) {
        throw new Error('TINE: "character" node "' + state.currentId + '" needs a "character" id');
      }
      var taken = new Set();
      state.stage.characters.forEach(function (existing) {
        if (existing.id !== id) taken.add(existing.position);
      });
      var entry = resolveCharacterEntry({
        id: id,
        expression: node.expression,
        position: node.position,
        sprite: node.sprite,
      }, taken);
      if (entry) {
        // Re-showing a character already on stage without an expression
        // keeps the sprite it currently has.
        var existing = null;
        state.stage.characters.forEach(function (c) {
          if (c.id === id) existing = c;
        });
        if (existing && node.expression === undefined && !node.sprite) {
          entry.sprite = existing.sprite;
          entry.expression = existing.expression;
        }
        upsertCharacter(entry, node.position === undefined);
      }
      var rendered = renderCharacters();
      if (action === "show") {
        var charTransition = resolveCharacterTransition(node);
        var shownEl = id ? rendered[id] || findCharacterElement(id) : null;
        if (charTransition && shownEl) {
          animateCharacterIn(shownEl, charTransition, after);
          return;
        }
      }
      after();
      return;
    }
    throw new Error('TINE: unknown character action "' + action + '" at "' + state.currentId + '" (expected show, hide or expression)');
  }

  function applyAudioNode(node) {
    var action = node.action || "music";
    if (action === "music") {
      if (node.resource === undefined) {
        throw new Error('TINE: "audio" music node "' + state.currentId + '" needs a "resource"');
      }
      if (node.resource === null) {
        stopMusic();
        return;
      }
      applyMusic({
        src: resolveResource("music", node.resource, "music"),
        volume: node.volume,
        loop: node.loop,
      });
      return;
    }
    if (action === "sound") {
      if (!node.resource) {
        throw new Error('TINE: "audio" sound node "' + state.currentId + '" needs a "resource"');
      }
      playSfx({ src: resolveResource("sounds", node.resource, "sound"), volume: node.volume });
      return;
    }
    if (action === "stop") {
      stopMusic();
      return;
    }
    throw new Error('TINE: unknown audio action "' + action + '" at "' + state.currentId + '" (expected music, sound or stop)');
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
    gotoStep(id, opts || {}, 0);
  }

  // Synchronous step machine. When a node requests a background transition,
  // processing pauses (via maybeTransition's callback) until it finishes,
  // then resumes at the same node — by then the background is already the
  // target, so the transition is not re-triggered.
  function gotoStep(currentId, opts, autoSteps) {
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

      if (
        maybeTransition(node, function () {
          gotoStep(currentId, opts, autoSteps);
        })
      ) {
        return;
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
        case "scene": {
          if (!node.next) throw new Error('TINE: "scene" node "' + currentId + '" needs a "next" node');
          currentId = node.next;
          if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + currentId + "\")");
          continue;
        }
        case "character": {
          applyCharacterNode(node, function () {
            if (!node.next) throw new Error('TINE: "character" node "' + currentId + '" needs a "next" node');
            var target = node.next;
            if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + target + "\")");
            gotoStep(target, opts, autoSteps);
          });
          return;
        }
        case "audio": {
          applyAudioNode(node);
          if (!node.next) throw new Error('TINE: "audio" node "' + currentId + '" needs a "next" node');
          currentId = node.next;
          if (++autoSteps > MAX_AUTO_STEPS) throw new Error("TINE: too many automatic transitions (possible loop at \"" + currentId + "\")");
          continue;
        }
        case "cg": {
          if ((node.action || "show") === "hide") hideCG();
          else showCG(node.resource || node.cg || node.image);
          if (!node.next) throw new Error('TINE: "cg" node "' + currentId + '" needs a "next" node');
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
            '" (expected dialogue, choice, if, set, jump, scene, character, audio, cg or end)'
          );
      }
    }
  }

  function renderDialogue(node) {
    stopTyping();
    clearChildren(elOf("choices"));
    if (node.expression && node.character) {
      var onStage = null;
      state.stage.characters.forEach(function (entry) {
        if (entry.id === node.character) onStage = entry;
      });
      if (onStage) {
        var def = characterDef(onStage.id);
        var resolved = resolveExpressionSprite(onStage.id, node.expression, def);
        onStage.sprite = resolved.sprite;
        onStage.expression = resolved.expression;
        renderCharacters();
      }
    }
    renderSpeaker(resolveSpeakerName(node.character));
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
    function proceed() {
      applySet(option.set);
      applyStageFields(option);
      gotoNode(option.next);
    }
    if (maybeTransition(option, proceed)) return;
    proceed();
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
    CHARACTER_POSITIONS: CHARACTER_POSITIONS.slice(),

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
          transition: options.transition,
          endText: options.endText,
          audioFactory: options.audioFactory,
        },
        selectors: selectors,
        definitions: options.definitions || {},
        warnings: [],
        storage: resolveStorage(options),
        variables: {},
        currentId: null,
        ended: false,
        ending: null,
        stage: { background: null, characters: [], music: null },
        music: null,
        musicToken: 0,
        musicObjectUrl: null,
        audioUrlCache: new Map(),
        pendingMusic: null,
        audioUnlockBound: false,
        typing: { active: false, full: "", shown: 0, timer: null },
      };

      var dialogueBox = elOf("dialogueBox");
      if (dialogueBox && !dialogueBox._tineBound) {
        dialogueBox._tineBound = true;
        dialogueBox.addEventListener("click", function () { TINE.next(); });
      }

      hideEnding();
      hideCG();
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
      hideCG();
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

    getCharacter: function (id) {
      if (!state) throw new Error("TINE.getCharacter: call TINE.start(story, options) first");
      var def = characterDef(id);
      if (!def) {
        throw new Error('TINE: unknown character "' + id + '" (not in definitions.characters)');
      }
      return def;
    },

    getExpression: function (characterId, expressionId) {
      var def = TINE.getCharacter(characterId);
      var resolved = resolveExpressionSprite(characterId, expressionId, def);
      if (!resolved.sprite) {
        throw new Error('TINE: character "' + characterId + '" has no expression sprites registered');
      }
      return resolved.sprite;
    },

    getBackground: function (id) {
      if (!state) throw new Error("TINE.getBackground: call TINE.start(story, options) first");
      return resolveResourceStrict("backgrounds", id, "background");
    },

    getMusic: function (id) {
      if (!state) throw new Error("TINE.getMusic: call TINE.start(story, options) first");
      return resolveResourceStrict("music", id, "music");
    },

    getSound: function (id) {
      if (!state) throw new Error("TINE.getSound: call TINE.start(story, options) first");
      return resolveResourceStrict("sounds", id, "sound");
    },

    getCG: function (id) {
      if (!state) throw new Error("TINE.getCG: call TINE.start(story, options) first");
      return resolveResourceStrict("cg", id, "CG");
    },

    showCG: function (resource) {
      if (!state) throw new Error("TINE.showCG: call TINE.start(story, options) first");
      showCG(resource);
    },

    hideCG: function () {
      if (!state) return;
      hideCG();
    },

    getWarnings: function () {
      if (!state) return [];
      return state.warnings.slice();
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
      hideCG();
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
