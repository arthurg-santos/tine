pub mod builder;
pub mod cli;
pub mod commands;
pub mod error;
pub mod project;
pub mod template;

use anyhow::Result;
use clap::Parser;

use cli::{Cli, Commands};

pub fn execute(cli: Cli) -> Result<()> {
    match cli.command {
        Commands::New { name } => commands::new::run(&name),
        Commands::Run { path } => commands::run::run(path.as_deref()),
        Commands::Build { path } => commands::build::run(path.as_deref()),
        Commands::Doctor { path } => commands::doctor::run(path.as_deref()),
        Commands::Validate { path } => commands::validate::run(path.as_deref()),
    }
}

pub fn main_entry() -> std::process::ExitCode {
    let cli = Cli::parse();
    match execute(cli) {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(err) => {
            if let Some(status) = err.downcast_ref::<error::SilentExitStatus>() {
                return std::process::ExitCode::from(status.0.clamp(1, 255) as u8);
            }
            if let Some(status) = err.downcast_ref::<error::ExitStatusError>() {
                eprintln!("error: command failed with exit code {}", status.0);
                return std::process::ExitCode::from(status.0.clamp(1, 255) as u8);
            }
            eprintln!("error: {err:#}");
            std::process::ExitCode::FAILURE
        }
    }
}
