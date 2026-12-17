use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};

use super::config::ProjectConfig;

pub const CONFIG_FILE: &str = "tine.json";

/// Walk up from `start` looking for a project root (a directory containing
/// `tine.json`). Returns `None` when no project is found.
pub fn find_project_root(start: &Path) -> Option<PathBuf> {
    let mut dir = if start.is_file() {
        start.parent()?.to_path_buf()
    } else {
        start.to_path_buf()
    };
    loop {
        if dir.join(CONFIG_FILE).is_file() {
            return Some(dir);
        }
        if !dir.pop() {
            return None;
        }
    }
}

/// Resolve the project root for a command argument: an explicit path must
/// itself be a project root; otherwise discovery walks up from `cwd`.
pub fn resolve_project_root(arg: Option<&Path>, cwd: &Path) -> Result<PathBuf> {
    match arg {
        Some(path) => {
            let abs = if path.is_absolute() {
                path.to_path_buf()
            } else {
                cwd.join(path)
            };
            if abs.join(CONFIG_FILE).is_file() {
                Ok(abs)
            } else {
                bail!(
                    "no tine.json found in {} — not a TINE project directory",
                    abs.display()
                )
            }
        }
        None => find_project_root(cwd).with_context(|| {
            format!(
                "no TINE project found here or in any parent directory (looking for {CONFIG_FILE}). \
                 Run this command inside a project created with `tine new <name>`."
            )
        }),
    }
}

pub fn load_config(root: &Path) -> Result<ProjectConfig> {
    let path = root.join(CONFIG_FILE);
    let text = std::fs::read_to_string(&path)
        .with_context(|| format!("could not read {}", path.display()))?;
    let config: ProjectConfig = serde_json::from_str(&text)
        .with_context(|| format!("invalid JSON in {}", path.display()))?;
    config
        .validate()
        .with_context(|| format!("invalid configuration in {}", path.display()))?;
    Ok(config)
}
