use std::path::PathBuf;

fn repo_file(parts: &[&str]) -> PathBuf {
    let mut path = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    for part in parts {
        path.push(part);
    }
    path
}

#[test]
fn example_runtime_copy_matches_template() {
    let template = std::fs::read(repo_file(&["templates", "default", "tine", "tine-vn.js"]))
        .expect("template runtime must exist");
    let example = std::fs::read(repo_file(&["examples", "test-novel", "tine", "tine-vn.js"]))
        .expect("example runtime copy must exist");
    assert_eq!(
        template, example,
        "examples/test-novel must ship the current runtime"
    );
}

#[test]
fn example_is_a_complete_playable_project() {
    let root = repo_file(&["examples", "test-novel"]);
    for required in [
        "index.html",
        "style.css",
        "script.js",
        "story.js",
        "definitions.js",
        "tine/tine-vn.js",
        "assets/cg/first-day.png",
        "assets/backgrounds/classroom.png",
        "assets/backgrounds/park.png",
        "assets/characters/mika-happy.png",
        "assets/characters/mika-sad.png",
        "assets/characters/daichi-surprised.png",
        "assets/music/calm.wav",
        "assets/music/bright.wav",
        "assets/sounds/click.wav",
    ] {
        assert!(
            root.join(required).exists(),
            "example is missing {required}"
        );
    }

    let story = std::fs::read_to_string(root.join("story.js")).unwrap();
    assert!(
        story.matches("type: \"end\"").count() >= 2,
        "example needs at least two endings"
    );
    assert!(
        story.contains("type: \"if\""),
        "example must use a condition branch"
    );
    assert!(
        story.contains("affection >= 2"),
        "example must gate content on a variable"
    );
    assert!(story.contains("window.novelStory"));

    let definitions = std::fs::read_to_string(root.join("definitions.js")).unwrap();
    assert!(
        definitions.contains("window.novelDefinitions"),
        "example must define window.novelDefinitions"
    );
    assert!(
        definitions.contains("first_day: \"assets/cg/first-day.png\""),
        "example must register its CG centrally"
    );

    let script = std::fs::read_to_string(root.join("script.js")).unwrap();
    assert!(
        script.contains("TINE.start(window.novelStory"),
        "example must start the runtime"
    );
    assert!(
        script.contains("TINE.save(1)"),
        "example must demonstrate saving"
    );
    assert!(
        script.contains("TINE.load(1)"),
        "example must demonstrate loading"
    );

    assert!(
        script.contains("definitions: window.novelDefinitions"),
        "example must pass definitions to the runtime"
    );

    // Every asset path mentioned in definitions/story must exist on disk.
    for source in [&story, &definitions] {
        for token in source.split(|c: char| !(c.is_ascii_alphanumeric() || "/._-".contains(c))) {
            if let Some(asset) = token.strip_prefix("assets/") {
                if asset.contains('.') {
                    assert!(
                        root.join(token).exists(),
                        "source references missing asset {token}"
                    );
                }
            }
        }
    }
}

#[test]
fn example_passes_resource_validation() {
    let root = repo_file(&["examples", "test-novel"]);
    let warnings = tine::project::definitions::validate_project_resources(&root);
    assert!(
        warnings.is_empty(),
        "example must validate cleanly:\n{}",
        warnings.join("\n")
    );
}

#[test]
fn generated_project_passes_resource_validation() {
    let dir = std::env::temp_dir().join(format!("tine-defs-gen-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let out = std::process::Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "DefsNovel"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "setup failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let root = dir.join("DefsNovel");
    let warnings = tine::project::definitions::validate_project_resources(&root);
    assert!(
        warnings.is_empty(),
        "generated project must validate cleanly:\n{}",
        warnings.join("\n")
    );
    let _ = std::fs::remove_dir_all(&dir);
}
