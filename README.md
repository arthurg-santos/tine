# TINE

TINE (The Incredible Novel Engine) is a Rust command-line tool that creates
Visual Novel project structures and exports them as desktop applications.

It is a project generator and a desktop exporter. It is not a visual editor,
an IDE, or a narrative engine: you write the game yourself in HTML, CSS and
JavaScript, and TINE packages that work as a desktop app with
[Tauri 2](https://tauri.app/).

Copyright (c) 2026 OnGames. Released under the MIT License.

## What TINE does

- `tine new <name>` creates a ready-to-edit project: `index.html`,
  `style.css`, `script.js`, `story.js`, `definitions.js` (the central
  resource catalog), the TINE VN Runtime in `tine/tine-vn.js`, asset
  folders, a `tine.json` configuration file and a Tauri application
  skeleton in `src-tauri/`.
- `tine run` stages the web files and starts the project in Tauri's desktop
  development mode.
- `tine build` stages the web files and produces native distribution
  artifacts (AppImage/`.deb`/RPM bundles on Linux, NSIS/MSI installers on
  Windows) through the official Tauri bundler.
- `tine doctor` checks that Rust, cargo-tauri and the native WebView
  development libraries are present, and validates the current project.
- `tine validate` analyzes `story.js` and `definitions.js` — syntax,
  node references, defined characters/resources and asset files —
  reporting errors and warnings separately without modifying anything.

Every generated project ships the TINE VN Runtime, a dependency-free
JavaScript library that plays the narrative you write in `story.js`:
dialogue with a typing effect, choices, characters and backgrounds,
music and sound effects, variables and conditions, and save slots. The
interface it renders is ordinary HTML/CSS that you restyle freely (see
[TINE VN Runtime](#tine-vn-runtime)). Anything beyond that — menus,
mechanics, effects — stays yours to build in standard web technologies.

## Supported platforms

- Linux x64 — builds and runs with the system WebKitGTK stack.
- Windows x64 — builds on Windows and uses the system WebView2 runtime.
- macOS — the layout does not block it (icons for `.icns` are generated),
  but building on macOS has not been validated yet. Build on the platform
  you ship for; Tauri does not cross-compile installers from another OS.

A Tauri application renders your pages in the operating system's WebView.
It does not bundle a browser engine of its own. On Linux that means
WebKitGTK at runtime; on Windows, WebView2 (Windows 11 ships with it, and
the Windows bundler configuration can fetch the bootstrapper). The final
application needs no internet connection and no local web server: the web
files are embedded into the executable at build time.

## Architecture

```text
tine (this repository)
├── Cargo.toml              CLI crate: clap + serde, no other runtime deps
├── src/
│   ├── cli.rs              Argument parsing (clap derive)
│   ├── commands/           new, run, build, doctor
│   ├── project/            tine.json model, discovery, validation
│   ├── template/generator.rs  Writes a project from the embedded template
│   ├── builder/desktop.rs  Stages web assets, drives `cargo tauri`
│   └── error.rs            Exit-status propagation
├── templates/default/      Project template, incl. tine/tine-vn.js (VN Runtime)
├── examples/test-novel/    Playable example Visual Novel using the runtime
└── tests/                  CLI, creation, configuration, staging and runtime tests
```

`run` and `build` work in two steps. First TINE copies the web project
(everything at the root except `src-tauri/`, `dist/`, VCS and tooling files
such as `tine.json`) into `dist/`, preserving relative paths. Then it runs
`cargo tauri dev` or `cargo tauri build`, with `frontendDist` pointing at
`../dist`. The generated `src-tauri/build.rs` performs the same staging, so
plain `cargo tauri dev` / `cargo tauri build` inside a generated project
works too. External commands are always spawned with
`std::process::Command` and a fixed argument list — never through a shell.

## Requirements

To create projects you only need the `tine` binary. To run and build them
you need:

- Rust (stable) via [rustup](https://rustup.rs)
- The Tauri CLI 2: `cargo install tauri-cli --version '^2'`
- Native WebView development libraries for your platform, listed below.

Node.js is not required. Standard HTML/CSS/JavaScript projects need no
JavaScript framework and no package manager.

### Linux dependencies

Fedora:

```bash
sudo dnf install webkit2gtk4.1-devel gtk3-devel libsoup3-devel librsvg2-devel
```

Debian/Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Arch:

```bash
sudo pacman -S webkit2gtk-4.1 gtk3 libsoup3 base-devel librsvg
```

### Windows dependencies

Install Rust from rustup and the Microsoft C++ Build Tools (the "Desktop
development with C++" workload). WebView2 is normally already present on
Windows 10/11; if it is missing, users can install the
[WebView2 runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

### macOS dependencies

Install the Xcode Command Line Tools with `xcode-select --install`. macOS
support is planned; packaging has not been validated on macOS yet.

`tine doctor` prints what your machine is missing and how to install it.

## Installation

### From source

```bash
git clone git@github.com:arthurg-santos/tine.git
cd tine
cargo build --release
```

The binary is produced at `target/release/tine`. Copy it somewhere on your
`PATH`, for example:

```bash
cp target/release/tine ~/.local/bin/
```

### Build TINE itself

```bash
cargo build --release
cargo test
```

## Creating and editing a project

```bash
tine new MyNovel
cd MyNovel
```

Project names may contain letters, numbers, spaces, `-`, `_` and `.`.
Names that are paths, or reserved device names on Windows (`CON`, `AUX`,
…), are rejected. If the target directory already exists and is not empty,
TINE refuses to overwrite it.

Generated structure:

```text
MyNovel/
├── index.html
├── style.css
├── script.js
├── story.js
├── definitions.js
├── tine/
│   └── tine-vn.js
├── tine.json
├── README.md
├── .gitignore
├── assets/
│   ├── backgrounds/
│   ├── characters/<name>/
│   ├── music/
│   ├── sounds/
│   ├── images/
│   ├── cg/
│   └── fonts/
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/
    ├── icons/
    └── src/
        └── main.rs
```

Write the story in `story.js` and edit the web files directly. Put artwork
in `assets/images/`, backgrounds in `assets/backgrounds/`, music in
`assets/music/`, sound effects in `assets/sounds/` and fonts in
`assets/fonts/`, and reference them with relative paths
(`assets/images/title.png`). Additional root-level web files are staged
as well.

## Running a project

```bash
tine run
```

Run this inside the project directory (TINE walks up parent directories
looking for `tine.json`, and an explicit path argument is also accepted:
`tine run path/to/project`). The command stages the latest web files into
`dist/` and starts `cargo tauri dev`. After editing web files, restart
`tine run` to pick up the changes.

## Building an executable

```bash
tine build
```

TINE validates `tine.json`, stages the web assets, runs
`cargo tauri build` and prints where the artifacts were written:

- Linux: `src-tauri/target/release/bundle/` — AppImage, `.deb` and RPM
  bundles, plus the plain binary in `src-tauri/target/release/`.
- Windows (when built on Windows): `src-tauri\target\release\bundle\` —
  NSIS setup executable and/or MSI installer, depending on the bundler
  targets configured in `src-tauri/tauri.conf.json`, plus the `.exe`.

Build failures are reported with the exit code of the underlying build.

On newer Linux libraries the AppImage step can fail inside `linuxdeploy`
because its bundled `strip` is older than the system libraries. Running
`NO_STRIP=1 tine build` skips that strip step and completes the AppImage.

## TINE VN Runtime

Generated projects include `tine/tine-vn.js`, a dependency-free JavaScript
runtime that plays the narrative defined in `story.js`. There is no
custom script language and no build step: `index.html` loads the runtime,
then `definitions.js`, then `story.js`, then `script.js`, which starts
playback with both objects:

```javascript
TINE.start(window.novelStory, {
  definitions: window.novelDefinitions,
  textSpeed: 30,
});
```

### Definitions: the resource catalog

`definitions.js` registers every reusable resource once, as plain
JavaScript (`window.novelDefinitions`). The story then references ids
instead of repeating file paths:

```javascript
window.novelDefinitions = {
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
```

Organize one folder per character under `assets/characters/` with one
file per expression. The shape above is the contract; add entries freely
without breaking existing projects. Explicit file paths (containing `/`)
are still accepted anywhere an id is, for compatibility.

Unknown ids or expressions are never silent: the runtime logs
`TINE Warning: ...` with the node id (for example `Character "sayori"
references an unknown expression "crying".` followed by `Node:
dialogue_12`) and falls back to the default expression or raw value.
`tine build` runs the same checks ahead of packaging — missing files,
unknown references, invalid paths — printing them as warnings without
blocking the build, so you can still develop while art is in progress.

### Story format

`story.js` assigns an object with a `start` node id and a `nodes` map.
Ids below come from `definitions.js`:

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
      type: "dialogue", character: "sayori",
      text: "Oi! Que bom que você chegou!",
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

Node types:

- `dialogue` — `character` (id; the displayed name comes from the
  definitions), `text`, `next`, optional `expression` to swap that
  character's sprite in place. Clicking the dialogue box (or calling
  `TINE.next()`) reveals the full line while it is typing, then advances.
  `textSpeed` is milliseconds per character; `0` shows the whole line.
- `choice` — `options` (each with `text`, `next`, and optional `set`,
  `if`, `background`, `characters`, `music`, `sfx`, `cg`). Options whose
  `if` condition is false are not shown.
- `if` — `condition`, `then`, `else`; jumps immediately.
- `set` / `jump` — apply `set` variables and jump to `next` immediately.
- `scene` — applies `background` (id) and jumps to `next`.
- `character` — `action: "show" | "hide" | "expression"`, with
  `character`, `expression`, `position`; expression changes keep the
  current position. Jumps to `next`.
- `audio` — `action: "music" | "sound" | "stop"`, `resource` (music/sound
  id), `volume`, `loop`. Jumps to `next`.
- `cg` — `action: "show" | "hide"`, `resource` (CG id). Jumps to `next`.
- `end` — stops the story and shows the ending element.

Fields available on any node: `background` (id or path, empty clears),
`characters` (array of `{id, expression, position}` — legacy `sprite`
paths still work; positions `far-left`, `left`, `center-left`, `center`,
`center-right`, `right`, `far-right`), `music` (id,
path, `{src, volume, loop}`, or `null` to stop; loop defaults to true),
`sfx` (id/path or `{src, volume}`), `cg` (id/path or `null` to hide),
`set` (variables to assign when the node is entered), and `if`
(condition; dialogue/`set`/`jump` nodes are skipped to `next` when false).

#### Character positions

Seven built-in slots distribute characters proportionally across the
stage: `far-left`, `left`, `center-left`, `center`, `center-right`,
`right`, `far-right` (the classic three keep working). The runtime emits
`tine-character--<position>` on each sprite; the theme CSS anchors every
slot centered on its percentage of the stage width (9% to 91%), with a
small-screen media query that tightens the spread, so any number of
simultaneous characters stays spaced instead of overlapping. Expression
changes keep the character's current slot, and positions persist in
saves. Override the `.tine-character--*` rules in your CSS, or invent a
position name (for example `position: "near-left"`) and style
`.tine-character--near-left` yourself. If a character is shown without a
position, the runtime picks the first free slot — center first, then
outward — so unordered casts spread automatically.

#### Scene transitions

Any node that changes `background` may carry a `transition` — a string
(`"fade"`, `"dissolve"`, `"none"`) or `{ type, duration }` with the
duration in milliseconds:

```javascript
{
  type: "scene",
  background: "classroom",
  transition: { type: "dissolve", duration: 600 },
  next: "dialogue_1",
}
```

- `none` — instant swap (also the behavior when `transition` is absent,
  so older stories are unaffected).
- `fade` — the background fades out, swaps, then fades back in
  (half the duration each way).
- `dissolve` — the new background fades in over the old one, then
  replaces it.

While a transition runs, the following node is not executed yet;
characters stay on stage untouched. The default duration is
`options.transitionMs` (400), and `options.transition` sets a project-wide
default that nodes can override. When the operating system reports
`prefers-reduced-motion`, every transition becomes instant. Unknown
transition types and durations warn at runtime and are reported as
errors by `tine validate`. The theme CSS hooks are
`.tine-background.tine-fade-out` and `.tine-background-layer`.

#### Character transitions

`character` nodes with `action: "show"` or `"hide"` accept the same
`transition` field (string or `{ type, duration }` in milliseconds) with
character types: `instant`, `fade`, `slide-left`, `slide-right`,
`slide-up`, `slide-down`. Slides enter from the named side and exit
toward it (`slide-up` exits upward, `slide-down` downward); the sprite
then settles exactly on its `position` slot, and the following node
waits until the animation ends. Without `transition`, shows and hides
stay instant, exactly as before. Expression changes never animate and
never move the character, and sprites keep their DOM element across
re-renders, so one character's animation never restarts another's.
Invalid types warn at runtime (and are errors in `tine validate`, as are
character-only types used outside `character` nodes);
`prefers-reduced-motion` makes every character transition instant. The
duration defaults to `options.transitionMs` (400).

Conditions are parsed by the runtime, never evaluated as code. Syntax:
identifiers, numbers, `'quoted'` or `"quoted"` strings, `true`, `false`,
`null`, comparisons (`==`, `!=`, `>=`, `<=`, `>`, `<`), `&&`, `||`, `!`
and parentheses — for example `"affection >= 2 && met_sayori"`.

### API

```javascript
TINE.start(story, options);   // begins (or restarts) playback
TINE.next();                  // completes the line, then advances dialogue
TINE.restart();               // resets variables and stage, back to start
TINE.getVariable(name);
TINE.setVariable(name, value);
TINE.save(slot);              // node + variables + stage, per slot
TINE.load(slot);              // false when the slot is empty
TINE.hasSave(slot);
TINE.deleteSave(slot);
TINE.current();               // current node id
TINE.setMusicVolume(v);       // 0..1
TINE.setSfxVolume(v);         // 0..1
TINE.stopMusic();
TINE.getCharacter(id);        // definition object (throws if unknown)
TINE.getExpression(id, expr); // sprite path (default expression if omitted)
TINE.getBackground(id);
TINE.getMusic(id);
TINE.getSound(id);
TINE.getCG(id);
TINE.showCG(id);              // explicit paths also accepted by getters
TINE.hideCG();
TINE.getWarnings();           // [{ message, node }] collected so far
```

Options: `definitions` (the `window.novelDefinitions` catalog),
`textSpeed` (default 30), `musicVolume` (0.6), `sfxVolume`
(0.8), `transitionMs` (default transition duration in ms, 400),
`transition` (project-wide default transition), `endText`
(fallback ending line), `audioFactory` and `storage` (embedding hooks),
and `selectors` — CSS selectors for `stage`, `background`, `characters`,
`dialogueBox`, `speaker`, `text`, `choices`, `ending` and `cg` elements. The
defaults match the template's ids (`#tine-stage`, `#tine-text`, …
); point them at your own markup to restyle freely. Saves use
`localStorage` under the `tine-vn-save:<slot>` key and fall back to
memory when storage is unavailable.

A complete playable example lives in
[`examples/test-novel/`](examples/test-novel/): two characters with
expressions registered in `definitions.js`, two backgrounds, music and
sound ids, a CG node, choices gated by a variable, two endings, and
save/load buttons. `node --test tests/js/tine-vn.test.js` exercises
the runtime itself, including that example.

## Configuration reference

`tine.json` holds the project metadata:

```json
{
  "name": "MyNovel",
  "version": "0.1.0",
  "identifier": "com.tine.mynovel",
  "window": {
    "title": "MyNovel",
    "width": 1280,
    "height": 720,
    "resizable": true,
    "fullscreen": false
  },
  "build": {
    "frontendDist": "dist"
  }
}
```

- `name` — project name; must pass the same validation as `tine new`.
- `version` — `MAJOR.MINOR.PATCH` with plain integers.
- `identifier` — bundle identifier: at least two dot-separated segments,
  each starting with a letter and containing only letters, digits and
  hyphens. Keep this stable after you ship an update.
- `window.title`, `window.width`, `window.height` — initial window;
  width and height must be between 100 and 16384.
- `window.resizable`, `window.fullscreen` — window behaviour flags.
- `build.frontendDist` — single directory name inside the project root
  that receives the staged web assets. Defaults to `dist`.

Window size, title and identifier are copied into
`src-tauri/tauri.conf.json` when the project is created. Change
`tine.json` for validation and staging behaviour; change
`tauri.conf.json` for bundler targets, icons and installers.

## Validating a project

```bash
tine validate
```

Run inside a project (an explicit path argument works too). Validation is
read-only: no project file is modified. It checks `story.js` and
`definitions.js` for:

- syntax errors in either file (reported with line and column);
- `start`, `next`, `then`/`else` and choice-option targets that do not
  exist;
- characters, expressions, backgrounds, music, sounds and CGs that are
  referenced by id but not defined;
- missing or invalid asset files;
- unknown node types, invalid actions, missing required properties and
  wrongly typed properties.

Output separates errors from warnings and names the file, node and
property behind each diagnostic:

```text
TINE validate: /path/to/MyNovel

Errors (1):
  story.js — node "dialogue_1" property "next": References nonexistent node "nowhere"

Warnings (1):
  story.js — node "ghost": Node "ghost" is unreachable from start node "intro"

Result: FAILED — 1 error(s), 1 warning(s).
```

Exit codes: `0` when there are no errors (warnings allowed), `2` when
validation errors are found, and `1` for usage or I/O problems such as
running outside a project. Warnings cover things like unknown
properties, dead-end dialogues without `next`, unreachable nodes, and
definitions the story never uses. `tine build` runs the same checks
ahead of packaging and prints them as warnings without failing the
build, so in-progress artwork does not block development.

## Checking the environment

```bash
tine doctor
```

Reports the Rust and cargo-tauri versions, the Linux WebKitGTK/GTK/libsoup
development packages (via `pkg-config`), platform notes for Windows and
macOS, and whether the current project's `tine.json` is valid. The exit
code is non-zero when a required item is missing.

## Limitations

- Tauri builds native installers only on the platform you build on. There
  is no cross-compilation to Windows or macOS from Linux.
- Windows artifacts must be built on Windows; macOS artifacts on macOS
  (planned, not yet validated).
- The app uses the system WebView: WebKitGTK on Linux, WebView2 on
  Windows. Very old systems without WebView2 will need the runtime
  installed; the bundler can be configured to offer it.
- Web audio autoplay rules, font rendering and media codec support follow
  the platform WebView, which can differ slightly between Linux and
  Windows. Test your game on the platform you ship for.

## Troubleshooting

**`cargo-tauri was not found`** — install the CLI with
`cargo install tauri-cli --version '^2'` and make sure `~/.cargo/bin` is on
your `PATH`, then run `tine doctor`.

**Build fails mentioning webkit2gtk, gtk or libsoup on Linux** — the
development packages above are missing. `tine doctor` shows exactly which
`pkg-config` package is absent.

**Changed HTML/CSS but the app looks the same** — `tine run` stages files
each time it starts; restart it after edits. Plain `cargo tauri dev` also
restages through the generated `build.rs`, but a rebuild is triggered by
file changes, so saving the file is what matters.

**`no TINE project found`** — run from inside a generated project, or pass
the project path explicitly (`tine run path/to/project`).

**The built app opens a window with a blank page** — check that
`index.html` exists at the project root and that asset paths are relative
(`assets/images/...`, not `/assets/...` or `../assets/...`).

**`tine build` prints `warning: ... references missing file ...`** —
a path registered in `definitions.js` (or used in `story.js`) does not
exist on disk. The build continues; create the file at that path or fix
the registration. Runtime `TINE Warning:` lines in the browser console
name the node behind unknown ids/expressions the same way.

**Music does not play in the compiled app** — two different causes show
up in the runtime logs. (1) The desktop app's custom asset protocol
(`tauri://localhost/...`) cannot stream media into WebKitGTK: the
element fires `loadstart` then `error` with
`MEDIA_ERR_SRC_NOT_SUPPORTED` and `play()` rejects with
`NotSupportedError`, even though the same file plays over `file://` or
in VLC. The runtime therefore loads music and sound effects with
`fetch` and plays the resulting Blob URL (logs show `found` →
`loading file` → `fetched` → `loaded` → `playing`); if the fetch fails
it falls back to direct playback and says so. (2) WebViews refuse
audible autoplay before the first user interaction (`NotAllowedError`
from `play()`): the runtime logs the rejection and automatically retries
on the first click/keypress/touch. A persistent
`MEDIA_ERR_SRC_NOT_SUPPORTED` on the Blob URL instead points at a
missing codec in the system WebView (on Linux, install the GStreamer
plugins, e.g. `gstreamer1-plugins-good`/`-ugly`).

**AppImage bundling fails with `failed to run linuxdeploy`** — on systems
with very recent system libraries, the `strip` bundled inside the Tauri
`linuxdeploy` AppImage can fail on new ELF sections. `tine build` still
produces the plain binary, `.deb` and RPM; run `NO_STRIP=1 tine build`
to also complete the AppImage.

## Development

```bash
cargo test          # unit + integration tests
cargo clippy --all-targets
cargo fmt --check
node --test tests/js/tine-vn.test.js   # TINE VN Runtime narrative tests
```

Tests cover CLI help/version, project creation (including overwrite
protection and name validation), configuration validation, the asset
staging step used by `run` and `build`, `tine validate` (exit codes,
syntax/reference/resource diagnostics), and the VN Runtime (dialogue,
choices, conditions, staging, saves, and the bundled example). A full end-to-end Tauri build is
available as an explicitly invoked test:

```bash
cargo test --test build_workflow -- --ignored --nocapture
```

That test needs cargo-tauri and the platform WebView libraries, and takes
several minutes.

## Contributing

Issues and pull requests are welcome at
<https://github.com/arthurg-santos/tine>. Keep changes small, run
`cargo test` and `cargo fmt` before submitting, and do not document
features that do not exist yet.

## Dependencies and licenses

TINE depends on clap, serde, serde_json, anyhow and — through the
generated projects — Tauri 2 and tauri-build 2. All are permissive
(MIT/Apache-2.0). The generated application icons are original to this
repository.

## License

MIT. See [LICENSE](LICENSE).

Copyright (c) 2026 OnGames.
