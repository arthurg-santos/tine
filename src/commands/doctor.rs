use std::path::Path;
use std::process::Command;

use anyhow::Result;

use crate::builder::desktop::tauri_cli_version;
use crate::error::exit_status;
use crate::project::loader::{find_project_root, load_config};

#[derive(Clone, Copy, PartialEq)]
enum Status {
    Ok,
    Missing,
    Info,
}

struct Check {
    status: Status,
    label: String,
    detail: String,
}

fn version_of(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    text.lines().next().map(|l| l.trim().to_string())
}

fn present_check(label: &str, value: Option<String>, missing_hint: &str) -> Check {
    match value {
        Some(v) => Check {
            status: Status::Ok,
            label: label.to_string(),
            detail: v,
        },
        None => Check {
            status: Status::Missing,
            label: label.to_string(),
            detail: missing_hint.to_string(),
        },
    }
}

#[cfg(target_os = "linux")]
fn pkg_config_version(package: &str) -> Option<String> {
    version_of("pkg-config", &["--modversion", package])
}

pub fn run(path: Option<&Path>) -> Result<()> {
    let cwd = std::env::current_dir()?;
    let mut checks: Vec<Check> = Vec::new();

    checks.push(present_check(
        "rustc",
        version_of("rustc", &["--version"]),
        "install Rust from https://rustup.rs",
    ));
    checks.push(present_check(
        "cargo",
        version_of("cargo", &["--version"]),
        "install Rust from https://rustup.rs",
    ));
    checks.push(present_check(
        "cargo tauri (Tauri CLI 2)",
        tauri_cli_version(),
        "install with: cargo install tauri-cli --version '^2'",
    ));

    #[cfg(target_os = "linux")]
    {
        for (label, package, fedora, debian) in [
            (
                "WebKitGTK 4.1 (webkit2gtk-4.1)",
                "webkit2gtk-4.1",
                "dnf install webkit2gtk4.1-devel",
                "apt install libwebkit2gtk-4.1-dev",
            ),
            (
                "GTK 3 (gtk+-3.0)",
                "gtk+-3.0",
                "dnf install gtk3-devel",
                "apt install libgtk-3-dev",
            ),
            (
                "libsoup 3 (libsoup-3.0)",
                "libsoup-3.0",
                "dnf install libsoup3-devel",
                "apt install libsoup-3.0-dev",
            ),
        ] {
            checks.push(match pkg_config_version(package) {
                Some(v) => Check {
                    status: Status::Ok,
                    label: label.into(),
                    detail: format!("pkg-config reports version {v}"),
                },
                None => Check {
                    status: Status::Missing,
                    label: label.into(),
                    detail: format!("needed to compile and run the Tauri WebView on Linux; Fedora: {fedora}; Debian/Ubuntu: {debian}"),
                },
            });
        }
    }
    #[cfg(target_os = "windows")]
    {
        checks.push(Check {
            status: Status::Info,
            label: "WebView2 runtime".into(),
            detail: "required at runtime on Windows 10/11; the Tauri bundler can download the WebView2 bootstrapper when configured in tauri.conf.json (bundle.windows.webviewInstallMode)"
                .into(),
        });
    }
    #[cfg(target_os = "macos")]
    {
        checks.push(Check {
            status: Status::Info,
            label: "Xcode Command Line Tools".into(),
            detail: "install with: xcode-select --install (needed to build on macOS)".into(),
        });
    }

    let project_root = match path {
        Some(p) => {
            let abs = if p.is_absolute() {
                p.to_path_buf()
            } else {
                cwd.join(p)
            };
            Some(abs)
        }
        None => find_project_root(&cwd),
    };
    match &project_root {
        Some(root) => match load_config(root) {
            Ok(config) => {
                checks.push(Check {
                    status: Status::Ok,
                    label: "TINE project".into(),
                    detail: format!("'{}' at {} (tine.json is valid)", config.name, root.display()),
                });
                let resource_warnings =
                    crate::project::definitions::validate_project_resources(root);
                if !resource_warnings.is_empty() {
                    checks.push(Check {
                        status: Status::Info,
                        label: "Project resources".into(),
                        detail: format!(
                            "{} definition/story warning(s); run `tine build` to list them",
                            resource_warnings.len()
                        ),
                    });
                }
            }
            Err(e) => checks.push(Check {
                status: Status::Missing,
                label: "TINE project".into(),
                detail: format!("{e:#}"),
            }),
        },
        None => checks.push(Check {
            status: Status::Info,
            label: "TINE project".into(),
            detail: "no tine.json found from the current directory; run `tine doctor` inside a project to validate it".into(),
        }),
    }

    let mut missing = 0;
    for check in &checks {
        let (mark, word) = match check.status {
            Status::Ok => ("ok", "ok"),
            Status::Missing => {
                missing += 1;
                ("missing", "missing")
            }
            Status::Info => ("info", "info"),
        };
        println!("[{mark}] {}: {} — {}", word, check.label, check.detail);
    }

    if missing > 0 {
        println!();
        println!("{missing} required item(s) missing. Fix the items above, then run `tine doctor` again.");
        return Err(exit_status(1));
    }
    println!();
    println!("Environment looks ready. Native libraries are still needed on each platform where you build.");
    Ok(())
}
