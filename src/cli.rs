use std::path::PathBuf;

use clap::{Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(
    name = "tine",
    version,
    disable_version_flag = true,
    about = "TINE — The Incredible Novel Engine",
    long_about = "TINE is a lightweight Rust-based project generator and desktop exporter for HTML, CSS and JavaScript Visual Novels. It creates an editable project structure and packages it as a desktop application with Tauri 2. You write the game in standard web technologies; TINE handles project generation and desktop packaging.",
    arg_required_else_help = true
)]
pub struct Cli {
    /// Print version (-v and -V both work).
    #[arg(
        short = 'v',
        short_alias = 'V',
        long = "version",
        action = clap::ArgAction::Version
    )]
    pub version: Option<bool>,

    #[command(subcommand)]
    pub command: Commands,
}

#[derive(Debug, Subcommand)]
pub enum Commands {
    /// Create a new Visual Novel project from the default template.
    New {
        /// Project name, for example `MyNovel`. Used as the directory name.
        name: String,
    },
    /// Run the project in its desktop runtime (Tauri dev mode).
    Run {
        /// Project directory. Defaults to the current directory or a parent
        /// containing `tine.json`.
        #[arg(value_name = "PATH")]
        path: Option<PathBuf>,
    },
    /// Build the desktop application and print the artifact locations.
    Build {
        /// Project directory. Defaults to the current directory or a parent
        /// containing `tine.json`.
        #[arg(value_name = "PATH")]
        path: Option<PathBuf>,
    },
    /// Validate story.js/definitions.js without modifying the project.
    ///
    /// Prints errors and warnings separately. Exit codes: 0 when no
    /// errors (warnings allowed), 2 when validation errors are found,
    /// 1 for usage or I/O problems.
    Validate {
        /// Project directory. Defaults to the current directory or a parent
        /// containing `tine.json`.
        #[arg(value_name = "PATH")]
        path: Option<PathBuf>,
    },
    /// Check the local environment for Rust, Tauri and native dependencies.
    Doctor {
        /// Project directory to validate, if any. Defaults to project
        /// discovery from the current directory.
        #[arg(value_name = "PATH")]
        path: Option<PathBuf>,
    },
}
