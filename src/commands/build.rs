use std::path::Path;

use anyhow::Result;

use crate::builder::desktop::{build_app, stage_frontend};
use crate::project::loader::{load_config, resolve_project_root};

pub fn run(path: Option<&Path>) -> Result<()> {
    let cwd = std::env::current_dir()?;
    let root = resolve_project_root(path, &cwd)?;
    let config = load_config(&root)?;
    for warning in crate::project::definitions::validate_project_resources(&root) {
        eprintln!("warning: {warning}");
    }
    stage_frontend(&root, &config)?;
    let outcome = build_app(&root)?;
    println!("Build succeeded.");
    println!("Output directory: {}", outcome.bundle_dir.display());
    if outcome.artifacts.is_empty() {
        println!("No bundle artifacts were found under the output directory.");
    } else {
        println!("Artifacts:");
        for artifact in &outcome.artifacts {
            println!("  {}", artifact.display());
        }
    }
    Ok(())
}
