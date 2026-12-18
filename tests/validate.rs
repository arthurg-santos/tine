use std::path::PathBuf;
use std::process::Command;

fn make_project(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("tine-validate-test-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "ValNovel"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "setup failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    dir.join("ValNovel")
}

fn validate(root: &PathBuf) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_tine"))
        .arg("validate")
        .current_dir(root)
        .output()
        .unwrap()
}

fn rewrite(root: &std::path::Path, file: &str, from: &str, to: &str) -> String {
    let path = root.join(file);
    let content = std::fs::read_to_string(&path).unwrap();
    let replaced = content.replacen(from, to, 1);
    assert_ne!(
        content, replaced,
        "test setup: '{from}' not found in {file}"
    );
    std::fs::write(&path, &replaced).unwrap();
    replaced
}

#[test]
fn generated_project_validates_clean() {
    let root = make_project("clean");
    let out = validate(&root);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "exit={:?}\n{stdout}",
        out.status.code()
    );
    assert!(stdout.contains("Errors (0):"), "{stdout}");
    assert!(stdout.contains("Warnings (0):"), "{stdout}");
    assert!(stdout.contains("Result: OK"), "{stdout}");
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn dangling_next_fails_with_exit_2() {
    let root = make_project("dangling");
    rewrite(&root, "story.js", "next: \"choice\"", "next: \"nowhere\"");
    let out = validate(&root);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert_eq!(out.status.code(), Some(2), "{stdout}");
    assert!(stdout.contains("node \"dialogue_1\""), "{stdout}");
    assert!(stdout.contains("\"nowhere\""), "{stdout}");
    assert!(stdout.contains("Result: FAILED"), "{stdout}");
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn warnings_only_still_exit_zero() {
    let root = make_project("warnings");
    rewrite(
        &root,
        "story.js",
        "    end: {",
        "    ghost_node: { type: \"dialogue\", character: \"sayori\", text: \"boo\", next: \"end\" },\n    end: {",
    );
    let out = validate(&root);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "warnings must not fail validate:\n{stdout}"
    );
    assert!(stdout.contains("Warnings (1):"), "{stdout}");
    assert!(stdout.contains("unreachable"), "{stdout}");
    assert!(stdout.contains("Result: OK"), "{stdout}");
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn syntax_error_fails_and_files_are_untouched() {
    let root = make_project("syntax");
    std::fs::write(
        root.join("story.js"),
        "window.novelStory = { start: \"a\", nodes: { a: { type: \"end\" } };\n",
    )
    .unwrap();
    let before_story = std::fs::read(root.join("story.js")).unwrap();
    let before_defs = std::fs::read(root.join("definitions.js")).unwrap();

    let out = validate(&root);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert_eq!(out.status.code(), Some(2), "{stdout}");
    assert!(stdout.contains("Syntax error in story.js"), "{stdout}");
    assert_eq!(std::fs::read(root.join("story.js")).unwrap(), before_story);
    assert_eq!(
        std::fs::read(root.join("definitions.js")).unwrap(),
        before_defs
    );
    let _ = std::fs::remove_dir_all(root.parent().unwrap());
}

#[test]
fn validate_outside_project_exits_1() {
    let dir = std::env::temp_dir().join(format!("tine-validate-noproj-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .arg("validate")
        .current_dir(&dir)
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(1));
    let _ = std::fs::remove_dir_all(&dir);
}
