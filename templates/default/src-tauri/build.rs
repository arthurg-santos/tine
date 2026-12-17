// Stages the web project into ../dist so that plain `cargo tauri dev` and
// `cargo tauri build` also work without running `tine run` / `tine build`
// first. TINE's own staging (in the tine CLI) does the same copy.
use std::fs;
use std::path::{Path, PathBuf};

fn copy_recursive(src: &Path, dst: &Path) {
    let metadata = fs::symlink_metadata(src).expect("failed to stat web asset");
    if metadata.file_type().is_symlink() {
        panic!("refusing to stage symlink {}", src.display());
    }
    if metadata.is_dir() {
        fs::create_dir_all(dst).expect("failed to create dist directory");
        for entry in fs::read_dir(src).expect("failed to read web asset directory") {
            let entry = entry.expect("failed to read directory entry");
            let name = entry.file_name();
            if matches!(name.to_str(), Some(".git") | Some("target") | Some("node_modules")) {
                continue;
            }
            copy_recursive(&entry.path(), &dst.join(&name));
        }
    } else {
        fs::copy(src, dst).expect("failed to copy web asset into dist");
    }
}

fn stage_frontend(root: &Path) {
    let dist = root.join("dist");
    if dist.exists() {
        fs::remove_dir_all(&dist).expect("failed to clear dist directory");
    }
    fs::create_dir_all(&dist).expect("failed to create dist directory");

    for entry in fs::read_dir(root).expect("failed to read project root") {
        let entry = entry.expect("failed to read directory entry");
        let name = entry.file_name();
        if matches!(
            name.to_str(),
            Some("src-tauri")
                | Some("dist")
                | Some(".git")
                | Some("target")
                | Some("node_modules")
                | Some("tine.json")
                | Some("README.md")
                | Some(".gitignore")
        ) {
            continue;
        }
        copy_recursive(&entry.path(), &dist.join(&name));
    }

    println!("cargo:rerun-if-changed={}", root.join("index.html").display());
    println!("cargo:rerun-if-changed={}", root.join("style.css").display());
    println!("cargo:rerun-if-changed={}", root.join("script.js").display());
    println!("cargo:rerun-if-changed={}", root.join("assets").display());
}

fn main() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    if let Some(root) = manifest_dir.parent() {
        stage_frontend(root);
    }
    tauri_build::build()
}
