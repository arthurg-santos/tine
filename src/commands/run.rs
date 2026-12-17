use std::path::Path;

use anyhow::Result;

use crate::builder::desktop::{run_dev, stage_frontend};
use crate::project::loader::{load_config, resolve_project_root};

pub fn run(path: Option<&Path>) -> Result<()> {
    let cwd = std::env::current_dir()?;
    let root = resolve_project_root(path, &cwd)?;
    let config = load_config(&root)?;
    stage_frontend(&root, &config)?;
    run_dev(&root)
}
