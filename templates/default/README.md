# __PROJECT_NAME__

A Visual Novel project created with [TINE](https://github.com/arthurg-santos/tine)
(The Incredible Novel Engine). The game itself is plain HTML, CSS and
JavaScript — TINE only provides the project structure and packages it as a
desktop application with Tauri 2.

## Editing the game

- `index.html` — page structure and entry point
- `style.css` — presentation
- `script.js` — your dialogue system, menus and mechanics
- `assets/backgrounds/`, `assets/characters/`, `assets/music/`,
  `assets/sounds/`, `assets/images/`, `assets/fonts/` — local assets,
  referenced with relative paths such as `assets/images/title.png`

There is no prescribed dialogue format. Use whatever markup and JavaScript
approach fits your story.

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
