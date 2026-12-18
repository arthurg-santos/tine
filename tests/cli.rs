use std::process::Command;

fn tine(args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(args)
        .output()
        .expect("failed to run tine binary")
}

#[test]
fn help_lists_all_commands() {
    let out = tine(&["--help"]);
    assert!(
        out.status.success(),
        "help failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let stdout = String::from_utf8_lossy(&out.stdout);
    for needle in ["new", "run", "build", "doctor", "validate"] {
        assert!(
            stdout.contains(needle),
            "help output missing '{needle}':\n{stdout}"
        );
    }
}

#[test]
fn version_prints_name_and_version() {
    let out = tine(&["--version"]);
    assert!(out.status.success());
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        stdout.contains("tine"),
        "unexpected version output: {stdout}"
    );
}

#[test]
fn short_version_flags_work() {
    for flag in ["-v", "-V"] {
        let out = tine(&[flag]);
        assert!(out.status.success(), "{flag} failed");
        let stdout = String::from_utf8_lossy(&out.stdout);
        assert!(stdout.contains("tine"), "{flag} output: {stdout}");
    }
}

#[test]
fn no_arguments_prints_help() {
    let out = tine(&[]);
    // With no subcommand clap prints help to stderr and exits non-zero.
    let combined = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(
        combined.contains("Usage: tine"),
        "expected help output:\n{combined}"
    );
}

#[test]
fn run_outside_project_fails_with_guidance() {
    let dir = std::env::temp_dir().join(format!("tine-cli-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .arg("run")
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(!out.status.success());
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert!(
        stderr.contains("tine new"),
        "error should guide the user:\n{stderr}"
    );
    let _ = std::fs::remove_dir_all(&dir);
}
