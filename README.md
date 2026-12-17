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
  `style.css`, `script.js`, asset folders, a `tine.json` configuration file
  and a Tauri application skeleton in `src-tauri/`.
- `tine run` stages the web files and starts the project in Tauri's desktop
  development mode.
- `tine build` stages the web files and produces native distribution
  artifacts (AppImage/`.deb`/RPM bundles on Linux, NSIS/MSI installers on
  Windows) through the official Tauri bundler.
- `tine doctor` checks that Rust, cargo-tauri and the native WebView
  development libraries are present, and validates the current project.

The generated template is intentionally plain. There is no sample game and
no prescribed dialogue system: menus, characters, transitions and mechanics
are yours to implement in standard web technologies.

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
├── templates/default/      The project template `tine new` writes out
└── tests/                  CLI, creation, configuration and staging tests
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
├── tine.json
├── README.md
├── .gitignore
├── assets/
│   ├── backgrounds/
│   ├── characters/
│   ├── music/
│   ├── sounds/
│   ├── images/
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

Edit the three web files directly. Put artwork in `assets/images/`,
backgrounds in `assets/backgrounds/`, music in `assets/music/`, sound
effects in `assets/sounds/` and fonts in `assets/fonts/`, and reference
them with relative paths (`assets/images/title.png`). Additional
root-level web files are staged as well.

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

## Development

```bash
cargo test          # unit + integration tests
cargo clippy --all-targets
cargo fmt --check
```

Tests cover CLI help/version, project creation (including overwrite
protection and name validation), configuration validation, and the asset
staging step used by `run` and `build`. A full end-to-end Tauri build is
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
