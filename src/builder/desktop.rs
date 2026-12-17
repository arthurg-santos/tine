use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{bail, Context, Result};

use crate::error::exit_status;
use crate::project::config::ProjectConfig;

const STAGE_EXCLUDE_ROOT: &[&str] = &[
    "src-tauri",
    ".git",
    "target",
    "node_modules",
    "tine.json",
    "README.md",
    ".gitignore",
    ".DS_Store",
];
const STAGE_EXCLUDE_ANYWHERE: &[&str] = &[".git", "target", "node_modules"];

fn copy_recursive(src: &Path, dst: &Path) -> Result<()> {
    let file_type = src
        .symlink_metadata()
        .with_context(|| format!("could not stat {}", src.display()))?
        .file_type();
    if file_type.is_symlink() {
        bail!("refusing to stage symlink {}", src.display());
    }
    if file_type.is_dir() {
        std::fs::create_dir_all(dst)
            .with_context(|| format!("could not create directory {}", dst.display()))?;
        for entry in std::fs::read_dir(src)
            .with_context(|| format!("could not read directory {}", src.display()))?
        {
            let entry = entry?;
            let name = entry.file_name();
            if STAGE_EXCLUDE_ANYWHERE
                .iter()
                .any(|excluded| name.to_str() == Some(excluded))
            {
                continue;
            }
            copy_recursive(&entry.path(), &dst.join(&name))?;
        }
        Ok(())
    } else {
        std::fs::copy(src, dst)
            .with_context(|| format!("could not copy {} to {}", src.display(), dst.display()))?;
        Ok(())
    }
}

/// Stage the web assets from the project root into the configured
/// frontend-dist directory (`dist/` by default), which Tauri embeds in the
/// desktop binary. Everything at the root except TINE/tooling files and
/// `src-tauri/` is copied, preserving relative paths.
pub fn stage_frontend(root: &Path, config: &ProjectConfig) -> Result<PathBuf> {
    config.validate()?;
    let index = root.join("index.html");
    if !index.is_file() {
        bail!(
            "no index.html found in {} — the project entry point is missing",
            root.display()
        );
    }
    let dist = root.join(&config.build.frontend_dist);
    // frontendDist is validated to be a single relative name, so this join
    // cannot escape the project root. Guard anyway before removing anything.
    if dist.parent() != Some(root) {
        bail!(
            "refusing to stage assets outside the project root: {}",
            dist.display()
        );
    }
    if dist.exists() {
        std::fs::remove_dir_all(&dist)
            .with_context(|| format!("could not clear {}", dist.display()))?;
    }
    std::fs::create_dir_all(&dist)
        .with_context(|| format!("could not create {}", dist.display()))?;

    for entry in std::fs::read_dir(root)
        .with_context(|| format!("could not read directory {}", root.display()))?
    {
        let entry = entry?;
        let name = entry.file_name();
        let name_str = name.to_str().unwrap_or("");
        if name_str == config.build.frontend_dist || STAGE_EXCLUDE_ROOT.contains(&name_str) {
            continue;
        }
        copy_recursive(&entry.path(), &dist.join(&name))?;
    }
    Ok(dist)
}

const TAURI_CLI_MISSING: &str = "cargo-tauri was not found. Install the Tauri CLI with \
    `cargo install tauri-cli --version '^2'` and make sure ~/.cargo/bin is on your PATH, \
    then run `tine doctor` to re-check the environment.";

fn spawn_cargo_tauri(root: &Path, args: &[&str]) -> Result<std::process::ExitStatus> {
    Command::new("cargo")
        .args(["tauri"])
        .args(args)
        .current_dir(root)
        .status()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                anyhow::Error::msg(TAURI_CLI_MISSING.to_string())
            } else {
                anyhow::Error::new(e).context("failed to run `cargo tauri`")
            }
        })
}

/// Version string of the installed Tauri CLI, if available.
pub fn tauri_cli_version() -> Option<String> {
    let output = Command::new("cargo")
        .args(["tauri", "--version"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn run_dev(root: &Path) -> Result<()> {
    let status = spawn_cargo_tauri(root, &["dev"])?;
    if !status.success() {
        return Err(exit_status(status.code().unwrap_or(1)));
    }
    Ok(())
}

#[derive(Debug)]
pub struct BuildOutcome {
    pub bundle_dir: PathBuf,
    pub artifacts: Vec<PathBuf>,
}

pub fn build_app(root: &Path) -> Result<BuildOutcome> {
    let status = spawn_cargo_tauri(root, &["build"])?;
    if !status.success() {
        return Err(exit_status(status.code().unwrap_or(1)));
    }
    let bundle_dir = root.join("src-tauri/target/release/bundle");
    let mut artifacts = Vec::new();
    collect_files(&bundle_dir, &mut artifacts);
    artifacts.sort();
    Ok(BuildOutcome {
        bundle_dir,
        artifacts,
    })
}

fn collect_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_files(&path, out);
        } else {
            out.push(path);
        }
    }
}
