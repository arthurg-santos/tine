# __PROJECT_NAME__

A Visual Novel project created with [TINE](https://github.com/arthurg-santos/tine)
(The Incredible Novel Engine). The game itself is plain HTML, CSS and
JavaScript — TINE only provides the project structure and packages it as a
desktop application with Tauri 2.

## Editing the game

- `index.html` — page structure and entry point
- `style.css` — presentation
- `story.js` — your narrative, as JavaScript objects (see below)
- `script.js` — starts the TINE VN Runtime with your story
- `tine/tine-vn.js` — the TINE VN Runtime itself; local, no dependencies
- `assets/backgrounds/`, `assets/characters/`, `assets/music/`,
  `assets/sounds/`, `assets/images/`, `assets/fonts/` — local assets,
  referenced with relative paths such as `assets/images/title.png`

The runtime renders into the elements in `index.html` chosen by
`options.selectors` in `script.js`, so the interface stays plain HTML/CSS.

## Writing the story

`story.js` assigns an object to `window.novelStory`:

```javascript
window.novelStory = {
  start: "intro",
  nodes: {
    intro: {
      type: "dialogue",
      character: "Sayori",
      text: "Oi! Como você está?",
      background: "assets/backgrounds/classroom.png",
      characters: [
        { id: "sayori", position: "center",
          sprite: "assets/characters/sayori-happy.png", expression: "happy" },
      ],
      music: { src: "assets/music/calm.mp3", volume: 0.5, loop: true },
      set: { met_sayori: true },
      next: "choice",
    },
    choice: {
      type: "choice",
      options: [
        { text: "Estou bem!", next: "happy", set: { mood: "happy" } },
        { text: "Não muito...", next: "sad", if: "met_sayori", set: { mood: "sad" } },
      ],
    },
    happy: { type: "dialogue", character: "Sayori", text: "Que bom!", next: "end" },
    sad: { type: "dialogue", character: "Sayori", text: "Aconteceu alguma coisa?", next: "end" },
    end: { type: "end", text: "Fim." },
  },
};
```

Node types: `dialogue` (speaker, text, click or `TINE.next()` to advance,
`textSpeed` controls the typing effect and a click reveals the full line),
`choice`, `if` (`condition`, `then`, `else`), `set` and `jump` (advance
immediately), and `end`. Any node may also set `background`, `characters`
(positions `left`/`center`/`right`), `music` (string, `{src, volume, loop}`
or `null` to stop), `sfx`, and `set` variables. Conditions are strings such
as `"affection >= 2 && met_sayori"`: identifiers, numbers, quoted text,
`true`/`false`, comparisons (`== != >= <= > <`), `&&`, `||`, `!` and
parentheses. They are parsed by the runtime, never evaluated as code.

Runtime API (`TINE`): `start(story, options)`, `next()`, `restart()`,
`getVariable(name)`, `setVariable(name, value)`, `save(slot)`, `load(slot)`
(returns `false` when the slot is empty), plus `current()`, `hasSave(slot)`,
`deleteSave(slot)`, `setMusicVolume(v)`, `setSfxVolume(v)` and `stopMusic()`.
Saves store the current node, variables and stage (background, characters,
music) in `localStorage`. Options: `textSpeed` (ms per character, `0` for
instant), `musicVolume`, `sfxVolume`, `transitionMs`, `endText`, `selectors`
(CSS selectors for stage, background, characters, dialogue box, speaker,
text, choices and ending) and `audioFactory`/`storage` for embedding.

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
libraries needed to build on your platform.
