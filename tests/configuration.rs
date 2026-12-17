use std::path::PathBuf;
use std::process::Command;

fn make_project(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("tine-config-test-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "CfgNovel"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "setup failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    dir.join("CfgNovel")
}

fn doctor_status(root: &PathBuf) -> std::process::ExitStatus {
    Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["doctor"])
        .current_dir(root)
        .status()
        .unwrap()
}

#[test]
fn generated_config_is_valid() {
    let root = make_project("valid");
    let config: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(root.join("tine.json")).unwrap()).unwrap();
    assert_eq!(config["name"], "CfgNovel");
    assert_eq!(config["identifier"], "com.tine.cfgnovel");
    assert_eq!(config["window"]["width"], 1280);
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn invalid_identifier_is_rejected() {
    let root = make_project("badid");
    let mut config: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(root.join("tine.json")).unwrap()).unwrap();
    config["identifier"] = serde_json::Value::String("nodots".into());
    std::fs::write(
        root.join("tine.json"),
        serde_json::to_string_pretty(&config).unwrap(),
    )
    .unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["run"])
        .current_dir(&root)
        .output()
        .unwrap();
    assert!(
        !out.status.success(),
        "run must reject an invalid identifier"
    );
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn doctor_runs_inside_project() {
    let root = make_project("doctor");
    // Exit code depends on the host environment; the command must at least
    // print its checks instead of crashing.
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["doctor"])
        .current_dir(&root)
        .output()
        .unwrap();
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(stdout.contains("rustc"), "doctor output:\n{stdout}");
    assert!(stdout.contains("TINE project"), "doctor output:\n{stdout}");
    let _ = doctor_status(&root);
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}
