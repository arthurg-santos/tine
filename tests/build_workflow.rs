use std::path::PathBuf;
use std::process::Command;

/// The staging step of `tine build` / `tine run`: web files must land in
/// dist/ with relative paths intact, and tooling files must stay out.
/// A full Tauri build is exercised manually (see README) because it needs
/// the host's native WebView libraries and takes minutes; the ignored test
/// below runs it when explicitly requested.
#[test]
fn staging_copies_web_assets_and_skips_tooling() {
    let dir = std::env::temp_dir().join(format!("tine-stage-test-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let status = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "StageNovel"])
        .current_dir(&dir)
        .status()
        .unwrap();
    assert!(status.success());
    let root: PathBuf = dir.join("StageNovel");

    // Add a local asset and an extra root-level web file, as a user would.
    std::fs::write(root.join("assets/images/hello.txt"), "asset-bytes").unwrap();
    std::fs::write(root.join("extra.html"), "<p>extra</p>").unwrap();

    let config = tine::project::loader::load_config(&root).unwrap();
    let dist = tine::builder::desktop::stage_frontend(&root, &config).unwrap();

    assert!(dist.join("index.html").is_file());
    assert!(dist.join("style.css").is_file());
    assert!(dist.join("script.js").is_file());
    assert!(dist.join("story.js").is_file());
    assert!(dist.join("definitions.js").is_file());
    assert!(
        dist.join("tine/tine-vn.js").is_file(),
        "runtime must be staged with the project"
    );
    assert_eq!(
        std::fs::read_to_string(dist.join("assets/images/hello.txt")).unwrap(),
        "asset-bytes"
    );
    assert!(
        dist.join("extra.html").is_file(),
        "extra root web files must be staged"
    );
    assert!(
        !dist.join("tine.json").exists(),
        "tine.json is tooling, not web content"
    );
    assert!(
        !dist.join("src-tauri").exists(),
        "src-tauri must never be staged"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn staging_requires_index_html() {
    let dir = std::env::temp_dir().join(format!("tine-stage-test-missing-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "StageNovel"])
        .current_dir(&dir)
        .status()
        .unwrap();
    let root: PathBuf = dir.join("StageNovel");
    std::fs::remove_file(root.join("index.html")).unwrap();
    let config = tine::project::loader::load_config(&root).unwrap();
    assert!(tine::builder::desktop::stage_frontend(&root, &config).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}

/// Full end-to-end build. Run explicitly with:
///   cargo test --test build_workflow -- --ignored --nocapture
/// Requires cargo-tauri and the platform WebView development libraries
/// (see `tine doctor`).
#[test]
#[ignore = "runs a full Tauri build; invoke explicitly"]
fn full_desktop_build_produces_artifacts() {
    let dir = std::env::temp_dir().join(format!("tine-fullbuild-test-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    assert!(Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "BuildNovel"])
        .current_dir(&dir)
        .status()
        .unwrap()
        .success());
    let root = dir.join("BuildNovel");
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .arg("build")
        .current_dir(&root)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "tine build failed:\n{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let bundle = root.join("src-tauri/target/release/bundle");
    assert!(bundle.is_dir(), "bundle directory missing");
    let mut found = Vec::new();
    fn walk(dir: &std::path::Path, found: &mut Vec<PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let p = entry.path();
            if p.is_dir() {
                walk(&p, found);
            } else {
                found.push(p);
            }
        }
    }
    walk(&bundle, &mut found);
    assert!(!found.is_empty(), "no artifacts produced");
    let _ = std::fs::remove_dir_all(&dir);
}
