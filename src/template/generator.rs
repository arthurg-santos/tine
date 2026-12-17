use std::path::Path;

use anyhow::{bail, Context, Result};

use crate::project::config::ProjectConfig;
use crate::project::validation::{identifier_for_slug, slugify, validate_project_name};

const INDEX_HTML: &str = include_str!("../../templates/default/index.html");
const STYLE_CSS: &str = include_str!("../../templates/default/style.css");
const SCRIPT_JS: &str = include_str!("../../templates/default/script.js");
const STORY_JS: &str = include_str!("../../templates/default/story.js");
const DEFINITIONS_JS: &str = include_str!("../../templates/default/definitions.js");
const SAYORI_NORMAL_PNG: &[u8] =
    include_bytes!("../../templates/default/assets/characters/sayori/normal.png");
const SAYORI_HAPPY_PNG: &[u8] =
    include_bytes!("../../templates/default/assets/characters/sayori/happy.png");
const SAYORI_SAD_PNG: &[u8] =
    include_bytes!("../../templates/default/assets/characters/sayori/sad.png");
const CLASSROOM_PNG: &[u8] =
    include_bytes!("../../templates/default/assets/backgrounds/classroom.png");
const TINE_VN_JS: &str = include_str!("../../templates/default/tine/tine-vn.js");
const README_MD: &str = include_str!("../../templates/default/README.md");
const GITIGNORE: &str = include_str!("../../templates/default/.gitignore");
const TAURI_CARGO_TOML: &str = include_str!("../../templates/default/src-tauri/Cargo.toml");
const TAURI_CONF_JSON: &str = include_str!("../../templates/default/src-tauri/tauri.conf.json");
const BUILD_RS: &str = include_str!("../../templates/default/src-tauri/build.rs");
const MAIN_RS: &str = include_str!("../../templates/default/src-tauri/src/main.rs");
const CAPABILITIES_JSON: &str =
    include_str!("../../templates/default/src-tauri/capabilities/default.json");

const ICON_32: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/32x32.png");
const ICON_128: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/128x128.png");
const ICON_256: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/128x128@2x.png");
const ICON_PNG: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/icon.png");
const ICON_ICNS: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/icon.icns");
const ICON_ICO: &[u8] = include_bytes!("../../templates/default/src-tauri/icons/icon.ico");

const ASSET_DIRS: &[&str] = &[
    "assets/backgrounds",
    "assets/characters",
    "assets/characters/sayori",
    "assets/characters/monika",
    "assets/music",
    "assets/sounds",
    "assets/images",
    "assets/fonts",
    "assets/cg",
];

fn substitute(template: &str, config: &ProjectConfig, slug: &str) -> String {
    template
        .replace("__PROJECT_NAME__", &config.name)
        .replace("__SLUG_LIB__", &format!("{}_lib", slug.replace('-', "_")))
        .replace("__SLUG__", slug)
        .replace("__IDENTIFIER__", &config.identifier)
        .replace("__VERSION__", &config.version)
        .replace("__WINDOW_TITLE__", &config.window.title)
        .replace("__WIDTH__", &config.window.width.to_string())
        .replace("__HEIGHT__", &config.window.height.to_string())
}

fn write_file(path: &Path, contents: impl AsRef<[u8]>) -> Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .with_context(|| format!("could not create directory {}", parent.display()))?;
    }
    std::fs::write(path, contents).with_context(|| format!("could not write {}", path.display()))
}

/// Create a new project at `dest` (already resolved by the caller).
/// Refuses to write into a non-empty directory.
pub fn generate_project(name: &str, dest: &Path) -> Result<ProjectConfig> {
    validate_project_name(name)?;
    let slug = slugify(name);
    let config = ProjectConfig::new(name.to_string(), identifier_for_slug(&slug));
    config.validate()?;

    if dest.exists() {
        if !dest.is_dir() {
            bail!("{} already exists and is not a directory", dest.display());
        }
        let mut entries = std::fs::read_dir(dest)
            .with_context(|| format!("could not read directory {}", dest.display()))?;
        if entries.next().is_some() {
            bail!(
                "{} already exists and is not empty; tine new will not overwrite it. \
                 Choose a different name or remove the directory first.",
                dest.display()
            );
        }
    }

    std::fs::create_dir_all(dest)
        .with_context(|| format!("could not create directory {}", dest.display()))?;

    for dir in ASSET_DIRS {
        let dir_path = dest.join(dir);
        std::fs::create_dir_all(&dir_path)
            .with_context(|| format!("could not create directory {}", dir_path.display()))?;
        write_file(&dir_path.join(".gitkeep"), "")?;
    }

    write_file(
        &dest.join("index.html"),
        substitute(INDEX_HTML, &config, &slug),
    )?;
    write_file(&dest.join("style.css"), STYLE_CSS)?;
    write_file(
        &dest.join("script.js"),
        substitute(SCRIPT_JS, &config, &slug),
    )?;
    write_file(&dest.join("story.js"), STORY_JS)?;
    write_file(&dest.join("definitions.js"), DEFINITIONS_JS)?;
    write_file(
        &dest.join("assets/characters/sayori/normal.png"),
        SAYORI_NORMAL_PNG,
    )?;
    write_file(
        &dest.join("assets/characters/sayori/happy.png"),
        SAYORI_HAPPY_PNG,
    )?;
    write_file(
        &dest.join("assets/characters/sayori/sad.png"),
        SAYORI_SAD_PNG,
    )?;
    write_file(
        &dest.join("assets/backgrounds/classroom.png"),
        CLASSROOM_PNG,
    )?;
    write_file(&dest.join("tine").join("tine-vn.js"), TINE_VN_JS)?;
    write_file(
        &dest.join("README.md"),
        substitute(README_MD, &config, &slug),
    )?;
    write_file(&dest.join(".gitignore"), GITIGNORE)?;

    let config_json =
        serde_json::to_string_pretty(&config).context("could not serialize tine.json")?;
    write_file(&dest.join("tine.json"), format!("{config_json}\n"))?;

    let tauri_dir = dest.join("src-tauri");
    write_file(
        &tauri_dir.join("Cargo.toml"),
        substitute(TAURI_CARGO_TOML, &config, &slug),
    )?;
    write_file(
        &tauri_dir.join("tauri.conf.json"),
        substitute(TAURI_CONF_JSON, &config, &slug),
    )?;
    write_file(&tauri_dir.join("build.rs"), BUILD_RS)?;
    write_file(&tauri_dir.join("src").join("main.rs"), MAIN_RS)?;
    write_file(
        &tauri_dir.join("capabilities").join("default.json"),
        CAPABILITIES_JSON,
    )?;

    let icons = tauri_dir.join("icons");
    write_file(&icons.join("32x32.png"), ICON_32)?;
    write_file(&icons.join("128x128.png"), ICON_128)?;
    write_file(&icons.join("128x128@2x.png"), ICON_256)?;
    write_file(&icons.join("icon.png"), ICON_PNG)?;
    write_file(&icons.join("icon.icns"), ICON_ICNS)?;
    write_file(&icons.join("icon.ico"), ICON_ICO)?;

    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_dest(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("tine-gen-test-{tag}-{}", std::process::id()))
    }

    #[test]
    fn generates_substituted_project() {
        let dest = temp_dest("ok");
        let _ = std::fs::remove_dir_all(&dest);
        let cfg = generate_project("My Novel", &dest).unwrap();
        assert_eq!(cfg.identifier, "com.tine.my-novel");
        let html = std::fs::read_to_string(dest.join("index.html")).unwrap();
        assert!(html.contains("<title>My Novel</title>"));
        assert!(!html.contains("__PROJECT_NAME__"));
        let tauri_conf: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(dest.join("src-tauri/tauri.conf.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(tauri_conf["identifier"], "com.tine.my-novel");
        assert_eq!(tauri_conf["build"]["frontendDist"], "../dist");
        assert!(dest.join("assets/backgrounds").is_dir());
        assert!(
            dest.join("src-tauri/icons/icon.png").exists()
                || dest.join("src-tauri/icons/128x128.png").exists()
        );
        let _ = std::fs::remove_dir_all(&dest);
    }

    #[test]
    fn refuses_non_empty_directory() {
        let dest = temp_dest("full");
        let _ = std::fs::remove_dir_all(&dest);
        std::fs::create_dir_all(&dest).unwrap();
        std::fs::write(dest.join("keep.txt"), "keep").unwrap();
        assert!(generate_project("MyNovel", &dest).is_err());
        assert_eq!(
            std::fs::read_to_string(dest.join("keep.txt")).unwrap(),
            "keep"
        );
        let _ = std::fs::remove_dir_all(&dest);
    }
}
