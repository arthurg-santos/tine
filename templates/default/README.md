# __PROJECT_NAME__

A Visual Novel project created with [TINE](https://github.com/arthurg-santos/tine)
(The Incredible Novel Engine). The game itself is plain HTML, CSS and
JavaScript — TINE only provides the project structure and packages it as a
desktop application with Tauri 2.

## Editing the game

- `index.html` — page structure and entry point
- `style.css` — presentation
- `story.js` — your narrative, as JavaScript objects (see below)
- `definitions.js` — central catalog: characters and their expressions,
  backgrounds, music, sounds and CGs, registered once by id
- `script.js` — starts the TINE VN Runtime with your story and definitions
- `tine/tine-vn.js` — the TINE VN Runtime itself; local, no dependencies
- `assets/characters/<name>/`, `assets/backgrounds/`, `assets/music/`,
  `assets/sounds/`, `assets/cg/`, `assets/images/`, `assets/fonts/` —
  local assets, referenced from `definitions.js` by id

The runtime renders into the elements in `index.html` chosen by
`options.selectors` in `script.js`, so the interface stays plain HTML/CSS.

## Writing the story

`story.js` assigns an object to `window.novelStory`:

Register resources once in `definitions.js` (`window.novelDefinitions`):
characters with named expressions (one file per expression, conventionally
in `assets/characters/<id>/<expression>.png`), plus `backgrounds`,
`music`, `sounds` and `cg` maps from id to file path. The story then uses
only ids:

```javascript
window.novelStory = {
  start: "intro",
  nodes: {
    intro: { type: "scene", background: "classroom", next: "sayori_appears" },
    sayori_appears: {
      type: "character", action: "show", character: "sayori",
      expression: "happy", position: "left", next: "dialogue_1",
    },
    dialogue_1: {
      type: "dialogue", character: "sayori", text: "Oi! Que bom que você chegou!",
      set: { met_sayori: true }, next: "choice",
    },
    choice: {
      type: "choice",
      options: [
        { text: "Estou bem!", next: "happy", set: { mood: "happy" } },
        { text: "Não muito...", next: "sayori_sad", if: "met_sayori", set: { mood: "sad" } },
      ],
    },
    happy: { type: "dialogue", character: "sayori", text: "Que bom!", next: "sayori_sad" },
    sayori_sad: {
      type: "character", action: "expression", character: "sayori",
      expression: "sad", next: "dialogue_2",
    },
    dialogue_2: {
      type: "dialogue", character: "sayori",
      text: "Na verdade, preciso conversar com você...", next: "end",
    },
    end: { type: "end", text: "Fim." },
  },
};
```

Node types: `dialogue` (character id — the speaker name comes from
`definitions.js` — text, optional `expression` to swap the sprite
in place; click or `TINE.next()` advances, `textSpeed` controls the typing
effect), `choice`, `if` (`condition`, `then`, `else`), `set` and `jump`
(advance immediately), `scene` (`background` id), `character`
(`action: "show" | "hide" | "expression"` with `character`, `expression`,
`position`), `audio` (`action: "music" | "sound" | "stop"`, `resource`
id, `volume`, `loop`), `cg` (`action: "show" | "hide"`, `resource` id),
and `end`. A node that changes `background` may add
`transition: { type: "fade" | "dissolve" | "none", duration: ms }` (or a
bare string); the next node waits for the transition to finish,
characters stay on stage, and `prefers-reduced-motion` makes every
transition instant. `character` show/hide nodes take their own
`transition` vocabulary — `"instant"`, `"fade"`, `"slide-left"`,
`"slide-right"`, `"slide-up"`, `"slide-down"` — animated into (or out
of) their position slot while the story waits. Any node may also set `background`, `characters`
(`[{id, expression, position}]`; positions are `far-left`, `left`,
`center-left`, `center`, `center-right`, `right`, `far-right`, or a custom
name with matching CSS — omitting `position` auto-distributes characters
to free slots, center first),
`music` (id, `{src, volume, loop}` or `null` to stop), `sfx`, `cg`, and
`set` variables. Explicit file paths still work wherever an id is accepted.
Conditions are strings such as `"affection >= 2 && met_sayori"`:
identifiers, numbers, quoted text, `true`/`false`, comparisons
(`== != >= <= > <`), `&&`, `||`, `!` and parentheses. They are parsed by
the runtime, never evaluated as code.

Runtime API (`TINE`): `start(story, options)`, `next()`, `restart()`,
`getVariable(name)`, `setVariable(name, value)`, `save(slot)`, `load(slot)`
(returns `false` when the slot is empty), `getCharacter(id)`,
`getExpression(id, expression?)`, `getBackground(id)`, `getMusic(id)`,
`getSound(id)`, `getCG(id)`, `showCG(id)`, `hideCG()`, plus `current()`,
`hasSave(slot)`, `deleteSave(slot)`, `setMusicVolume(v)`, `setSfxVolume(v)`,
`stopMusic()` and `getWarnings()`. The getters throw a clear error for
unknown ids. Saves store the current node, variables and stage
(background, characters, music) in `localStorage`. Options: `definitions`
(the `window.novelDefinitions` catalog), `textSpeed` (ms per character, `0`
for instant), `musicVolume`, `sfxVolume`, `transitionMs`, `endText`,
`selectors` (CSS selectors for stage, background, characters, dialogue
box, speaker, text, choices, ending and cg) and `audioFactory`/`storage`
for embedding.

Unknown ids and expressions never fail silently: the runtime logs
`TINE Warning: ...` with the node id and falls back (default expression,
raw speaker name), and `tine build` prints matching warnings for missing
files or undefined references without blocking the build.

## Running during development

From this directory:

```bash
tine run
```

This stages the web files into `dist/` and starts the desktop app with
Tauri dev mode, rebuilding as Rust-side files change. Re-run `tine run`
after editing `index.html`, `style.css`, `script.js` or `assets/` so the
changes are staged again.

## Building the desktop application

```bash
tine build
```

Distribution artifacts are written to `src-tauri/target/release/bundle/`
(for example an AppImage and a `.deb` on Linux, NSIS/MSI installers on
Windows when built there). The application runs offline; no web server is
needed. On Linux it uses the system WebKitGTK, and on Windows the system
WebView2 runtime.

## Configuration

Project metadata lives in `tine.json` (name, version, bundle identifier,
window size and title). The Tauri configuration is in
`src-tauri/tauri.conf.json`. Keep `identifier` stable after release if you
ship updates, since operating systems use it to recognise the app.

## Environment problems

Run `tine doctor` to check for Rust, the Tauri CLI and the native
libraries needed to build on your platform. Run `tine validate` to check
`story.js` and `definitions.js` for syntax errors, broken node
references, undefined characters/resources and missing asset files
(exit code 2 when errors are found; validation never modifies files).
