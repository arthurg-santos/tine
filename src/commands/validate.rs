use std::path::Path;

use anyhow::Result;

use crate::error::silent_exit_status;
use crate::project::definitions::{validate_project_detailed, Severity};
use crate::project::loader::{load_config, resolve_project_root};

pub fn run(path: Option<&Path>) -> Result<()> {
    let cwd = std::env::current_dir()?;
    let root = resolve_project_root(path, &cwd)?;
    // Invalid tine.json is a project error (exit 1 via the normal path).
    load_config(&root)?;

    let diagnostics = validate_project_detailed(&root);
    let errors: Vec<_> = diagnostics
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .collect();
    let warnings: Vec<_> = diagnostics
        .iter()
        .filter(|d| d.severity == Severity::Warning)
        .collect();

    println!("TINE validate: {}", root.display());
    println!();
    println!("Errors ({}):", errors.len());
    if errors.is_empty() {
        println!("  none");
    } else {
        for diagnostic in &errors {
            println!("  {diagnostic}");
        }
    }
    println!();
    println!("Warnings ({}):", warnings.len());
    if warnings.is_empty() {
        println!("  none");
    } else {
        for diagnostic in &warnings {
            println!("  {diagnostic}");
        }
    }
    println!();

    if errors.is_empty() {
        println!("Result: OK — 0 errors, {} warning(s).", warnings.len());
        Ok(())
    } else {
        println!(
            "Result: FAILED — {} error(s), {} warning(s).",
            errors.len(),
            warnings.len()
        );
        Err(silent_exit_status(2))
    }
}
