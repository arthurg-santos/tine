use std::path::PathBuf;
use std::process::Command;

fn temp_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("tine-create-test-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn new_creates_complete_project() {
    let dir = temp_dir("basic");
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "MyNovel"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "tine new failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let root = dir.join("MyNovel");
    for required in [
        "index.html",
        "style.css",
        "script.js",
        "story.js",
        "definitions.js",
        "tine/tine-vn.js",
        "assets/characters/sayori/normal.png",
        "assets/characters/sayori/happy.png",
        "assets/backgrounds/classroom.png",
        "assets/cg",
        "tine.json",
        "README.md",
        ".gitignore",
        "assets/backgrounds",
        "assets/characters",
        "assets/music",
        "assets/sounds",
        "assets/images",
        "assets/fonts",
        "src-tauri/Cargo.toml",
        "src-tauri/build.rs",
        "src-tauri/tauri.conf.json",
        "src-tauri/capabilities/default.json",
        "src-tauri/src/main.rs",
        "src-tauri/icons/icon.png",
    ] {
        assert!(
            root.join(required).exists(),
            "missing generated file: {required}"
        );
    }

    let html = std::fs::read_to_string(root.join("index.html")).unwrap();
    assert!(html.contains("style.css"), "index.html must load style.css");
    assert!(html.contains("script.js"), "index.html must load script.js");
    assert!(html.contains("<title>MyNovel</title>"));
    // Load order: runtime, definitions, story, bootstrap.
    let runtime_at = html
        .find("tine/tine-vn.js")
        .expect("index.html must load the runtime");
    let definitions_at = html
        .find("definitions.js")
        .expect("index.html must load definitions.js");
    let story_at = html
        .find("story.js")
        .expect("index.html must load story.js");
    let script_at = html
        .find("script.js")
        .expect("index.html must load script.js");
    assert!(
        runtime_at < definitions_at && definitions_at < story_at && story_at < script_at,
        "script load order is wrong:\n{html}"
    );
    let definitions = std::fs::read_to_string(root.join("definitions.js")).unwrap();
    assert!(
        definitions.contains("window.novelDefinitions"),
        "definitions.js must define window.novelDefinitions"
    );

    let script = std::fs::read_to_string(root.join("script.js")).unwrap();
    assert!(
        script.contains("TINE.start(window.novelStory"),
        "script.js must start the runtime:\n{script}"
    );
    assert!(
        script.contains("definitions: window.novelDefinitions"),
        "script.js must pass the definitions to the runtime:\n{script}"
    );
    let story = std::fs::read_to_string(root.join("story.js")).unwrap();
    assert!(
        story.contains("window.novelStory"),
        "story.js must define window.novelStory"
    );
    let css = std::fs::read_to_string(root.join("style.css")).unwrap();
    for position in [
        "far-left",
        "left",
        "center-left",
        "center",
        "center-right",
        "right",
        "far-right",
    ] {
        assert!(
            css.contains(&format!(".tine-character--{position}")),
            "generated style.css must define the {position} character slot"
        );
    }

    let runtime = std::fs::read_to_string(root.join("tine/tine-vn.js")).unwrap();
    assert!(
        runtime.contains("TINE.start"),
        "runtime must expose the TINE API"
    );

    // No unsubstituted placeholders may leak into the generated project.
    for file in [
        "index.html",
        "src-tauri/Cargo.toml",
        "src-tauri/tauri.conf.json",
    ] {
        let content = std::fs::read_to_string(root.join(file)).unwrap();
        assert!(
            !content.contains("__PROJECT_NAME__"),
            "{file} still has a placeholder"
        );
        assert!(
            !content.contains("__SLUG__"),
            "{file} still has a placeholder"
        );
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn new_refuses_to_overwrite_existing_project() {
    let dir = temp_dir("overwrite");
    let bin = env!("CARGO_BIN_EXE_tine");
    assert!(Command::new(bin)
        .args(["new", "MyNovel"])
        .current_dir(&dir)
        .status()
        .unwrap()
        .success());
    let marker = dir.join("MyNovel/index.html");
    let before = std::fs::read_to_string(&marker).unwrap();
    let out = Command::new(bin)
        .args(["new", "MyNovel"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(!out.status.success(), "second `tine new` must fail");
    assert_eq!(
        std::fs::read_to_string(&marker).unwrap(),
        before,
        "existing project must be untouched"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn new_rejects_path_like_names() {
    let dir = temp_dir("evil");
    let out = Command::new(env!("CARGO_BIN_EXE_tine"))
        .args(["new", "../evil"])
        .current_dir(&dir)
        .output()
        .unwrap();
    assert!(!out.status.success());
    assert!(!dir.join("../evil").exists());
    let _ = std::fs::remove_dir_all(&dir);
}
