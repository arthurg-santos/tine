//! Build-time validation of `definitions.js`/`story.js` resource references.
//!
//! The validator parses the plain-JavaScript object subset used by both
//! files (objects, arrays, strings, numbers, booleans, null) and reports
//! missing asset files, unknown ids/expressions and invalid paths as
//! warnings. It never fails the build by itself: developers may still be
//! creating artwork while writing the story.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

#[derive(Debug, Clone, PartialEq)]
pub enum JsValue {
    Str(String),
    Bare(String),
    Object(BTreeMap<String, JsValue>),
    List(Vec<JsValue>),
}

impl JsValue {
    pub fn as_object(&self) -> Option<&BTreeMap<String, JsValue>> {
        match self {
            JsValue::Object(map) => Some(map),
            _ => None,
        }
    }
    pub fn as_list(&self) -> Option<&Vec<JsValue>> {
        match self {
            JsValue::List(list) => Some(list),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            JsValue::Str(s) => Some(s),
            JsValue::Bare(s) => Some(s),
            _ => None,
        }
    }
    pub fn get(&self, key: &str) -> Option<&JsValue> {
        self.as_object().and_then(|map| map.get(key))
    }
}

struct Parser {
    chars: Vec<char>,
    pos: usize,
}

impl Parser {
    fn new(src: &str) -> Self {
        Self {
            chars: src.chars().collect(),
            pos: 0,
        }
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn bump(&mut self) -> Option<char> {
        let c = self.peek();
        if c.is_some() {
            self.pos += 1;
        }
        c
    }

    fn skip_ws_and_comments(&mut self) {
        loop {
            match self.peek() {
                Some(c) if c.is_whitespace() => {
                    self.pos += 1;
                }
                Some('/') if self.chars.get(self.pos + 1) == Some(&'/') => {
                    while let Some(c) = self.peek() {
                        if c == '\n' {
                            break;
                        }
                        self.pos += 1;
                    }
                }
                Some('/') if self.chars.get(self.pos + 1) == Some(&'*') => {
                    self.pos += 2;
                    while self.pos + 1 < self.chars.len()
                        && !(self.chars[self.pos] == '*' && self.chars[self.pos + 1] == '/')
                    {
                        self.pos += 1;
                    }
                    self.pos = (self.pos + 2).min(self.chars.len());
                }
                _ => break,
            }
        }
    }

    fn parse_string(&mut self) -> Result<String, String> {
        let quote = self.bump().ok_or("unterminated string")?;
        let mut out = String::new();
        loop {
            match self.bump() {
                None => return Err("unterminated string".into()),
                Some(c) if c == quote => return Ok(out),
                Some('\\') => match self.bump() {
                    Some('n') => out.push('\n'),
                    Some('t') => out.push('\t'),
                    Some('r') => out.push('\r'),
                    Some(other) => out.push(other),
                    None => return Err("unterminated escape".into()),
                },
                Some(c) => out.push(c),
            }
        }
    }

    fn parse_bare(&mut self) -> String {
        let mut out = String::new();
        while let Some(c) = self.peek() {
            if c.is_whitespace() || matches!(c, ',' | '}' | ']' | ')' | ':') {
                break;
            }
            out.push(c);
            self.pos += 1;
        }
        out
    }

    fn parse_value(&mut self) -> Result<JsValue, String> {
        self.skip_ws_and_comments();
        match self.peek() {
            Some('{') => {
                self.pos += 1;
                let mut map = BTreeMap::new();
                loop {
                    self.skip_ws_and_comments();
                    match self.peek() {
                        Some('}') => {
                            self.pos += 1;
                            return Ok(JsValue::Object(map));
                        }
                        Some('"') | Some('\'') => {
                            let key = self.parse_string()?;
                            self.skip_ws_and_comments();
                            if self.bump() != Some(':') {
                                return Err("expected ':' in object".into());
                            }
                            let value = self.parse_value()?;
                            map.insert(key, value);
                        }
                        Some(c) if c.is_ascii_alphabetic() || c == '_' || c == '$' => {
                            let key = self.parse_bare();
                            self.skip_ws_and_comments();
                            if self.bump() != Some(':') {
                                return Err("expected ':' in object".into());
                            }
                            let value = self.parse_value()?;
                            map.insert(key, value);
                        }
                        _ => return Err("unexpected token in object".into()),
                    }
                    self.skip_ws_and_comments();
                    match self.peek() {
                        Some(',') => {
                            self.pos += 1;
                        }
                        Some('}') => {}
                        _ => return Err("expected ',' or '}' in object".into()),
                    }
                }
            }
            Some('[') => {
                self.pos += 1;
                let mut list = Vec::new();
                loop {
                    self.skip_ws_and_comments();
                    match self.peek() {
                        Some(']') => {
                            self.pos += 1;
                            return Ok(JsValue::List(list));
                        }
                        Some(',') => {
                            self.pos += 1;
                        }
                        _ => {
                            list.push(self.parse_value()?);
                            self.skip_ws_and_comments();
                            if self.peek() == Some(',') {
                                self.pos += 1;
                            }
                        }
                    }
                }
            }
            Some('"') | Some('\'') => Ok(JsValue::Str(self.parse_string()?)),
            Some(_) => Ok(JsValue::Bare(self.parse_bare())),
            None => Err("unexpected end of input".into()),
        }
    }
}

/// Parse the object assigned in a file like `window.novelDefinitions = { ... };`.
pub fn parse_assigned_object(src: &str) -> Result<JsValue, String> {
    let mut parser = Parser::new(src);
    // Scan for the first top-level '=' outside strings/comments.
    loop {
        parser.skip_ws_and_comments();
        match parser.peek() {
            None => return Err("no assignment found".into()),
            Some('=') => {
                parser.pos += 1;
                return parser.parse_value();
            }
            Some('"') | Some('\'') => {
                parser.parse_string()?;
            }
            Some(_) => {
                parser.pos += 1;
            }
        }
    }
}

fn is_path_like(value: &str) -> bool {
    value.contains('/')
        || value.contains('\\')
        || [
            ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".mp3", ".ogg", ".wav", ".m4a",
            ".flac",
        ]
        .iter()
        .any(|ext| value.to_lowercase().ends_with(ext))
}

fn path_invalid(value: &str) -> bool {
    value.starts_with('/')
        || value.contains("://")
        || value.split('/').any(|segment| segment == "..")
}

struct Validator<'a> {
    root: &'a Path,
    definitions: Option<JsValue>,
    warnings: Vec<String>,
}

impl<'a> Validator<'a> {
    fn warn(&mut self, message: impl Into<String>) {
        self.warnings.push(message.into());
    }

    fn warn_node(&mut self, message: String, node: &str) {
        self.warnings.push(format!("{message} Node: {node}"));
    }

    fn section(&self, name: &str) -> Option<&BTreeMap<String, JsValue>> {
        self.definitions
            .as_ref()
            .and_then(|d| d.get(name))
            .and_then(|v| v.as_object())
    }

    fn check_file(&mut self, label: &str, path: &str) {
        if path_invalid(path) {
            self.warn(format!(
                "{label} references invalid path \"{path}\" (paths must be relative and stay inside the project)"
            ));
            return;
        }
        if !self.root.join(path).is_file() {
            self.warn(format!("{label} references missing file \"{path}\""));
        }
    }

    fn check_definitions(&mut self) {
        let Some(defs) = self.definitions.clone() else {
            return;
        };
        if let Some(characters) = defs.get("characters").and_then(|v| v.as_object()) {
            for (id, def) in characters {
                let Some(def) = def.as_object() else {
                    self.warn(format!(
                        "Character \"{id}\" must be an object with name/expressions"
                    ));
                    continue;
                };
                if !matches!(def.get("name"), Some(JsValue::Str(_))) {
                    self.warn(format!(
                        "Character \"{id}\" has no \"name\" in definitions.js"
                    ));
                }
                let expressions = def
                    .get("expressions")
                    .and_then(|v| v.as_object())
                    .cloned()
                    .unwrap_or_default();
                if let Some(default) = def.get("defaultExpression").and_then(|v| v.as_str()) {
                    if !expressions.contains_key(default) {
                        self.warn(format!(
                            "Character \"{id}\" references an unknown default expression \"{default}\""
                        ));
                    }
                }
                for (expr, path) in &expressions {
                    if let Some(path) = path.as_str() {
                        let label = format!("Character \"{id}\" expression \"{expr}\"");
                        self.check_file(&label, path);
                    } else {
                        self.warn(format!(
                            "Character \"{id}\" expression \"{expr}\" must be a file path string"
                        ));
                    }
                }
            }
        }
        for (section, label) in [
            ("backgrounds", "Background"),
            ("music", "Music"),
            ("sounds", "Sound"),
            ("cg", "CG"),
        ] {
            if let Some(entries) = defs.get(section).and_then(|v| v.as_object()).cloned() {
                for (id, path) in &entries {
                    if let Some(path) = path.as_str() {
                        self.check_file(&format!("{label} \"{id}\""), path);
                    } else {
                        self.warn(format!("{label} \"{id}\" must be a file path string"));
                    }
                }
            }
        }
    }

    fn section_has(&self, section: &str, id: &str) -> bool {
        self.section(section)
            .map(|map| map.contains_key(id))
            .unwrap_or(false)
    }

    fn section_nonempty(&self, section: &str) -> bool {
        self.section(section)
            .map(|map| !map.is_empty())
            .unwrap_or(false)
    }

    fn check_id(&mut self, section: &str, label: &str, id: &str, node: &str) {
        if id.is_empty() || is_path_like(id) || !self.section_nonempty(section) {
            return;
        }
        if !self.section_has(section, id) {
            self.warn_node(format!("Unknown {label} \"{id}\""), node);
        }
    }

    fn check_character_ref(&mut self, character: &str, expression: Option<&str>, node: &str) {
        if character.is_empty() || character.contains(' ') || is_path_like(character) {
            return;
        }
        if !self.section_nonempty("characters") {
            return;
        }
        if !self.section_has("characters", character) {
            self.warn_node(format!("Unknown character \"{character}\""), node);
            return;
        }
        if let Some(expr) = expression {
            let known = self
                .section("characters")
                .and_then(|chars| chars.get(character))
                .and_then(|def| def.get("expressions"))
                .and_then(|exprs| exprs.as_object())
                .map(|exprs| exprs.contains_key(expr))
                .unwrap_or(false);
            if !known {
                self.warn_node(
                    format!(
                        "Character \"{character}\" references an unknown expression \"{expr}\"."
                    ),
                    node,
                );
            }
        }
    }

    fn check_resource_field(&mut self, obj: &BTreeMap<String, JsValue>, key: &str, node: &str) {
        match obj.get(key) {
            Some(JsValue::Str(s)) => {
                let (section, label) = match key {
                    "background" => ("backgrounds", "background"),
                    "music" => ("music", "music"),
                    "sfx" => ("sounds", "sound"),
                    "cg" => ("cg", "CG"),
                    _ => return,
                };
                self.check_id(section, label, s, node);
            }
            Some(JsValue::Object(inner)) if key == "music" || key == "sfx" => {
                if let Some(JsValue::Str(src)) = inner.get("src") {
                    let (section, label) = if key == "music" {
                        ("music", "music")
                    } else {
                        ("sounds", "sound")
                    };
                    self.check_id(section, label, src, node);
                }
            }
            _ => {}
        }
    }

    fn collect_literal_paths(&mut self, value: &JsValue, node: &str, seen: &mut BTreeSet<String>) {
        match value {
            JsValue::Str(s) | JsValue::Bare(s) if s.starts_with("assets/") => {
                if seen.insert(s.clone()) {
                    if path_invalid(s) {
                        self.warn_node(format!("References invalid path \"{s}\""), node);
                    } else if !self.root.join(s).is_file() {
                        self.warn_node(format!("References missing file \"{s}\""), node);
                    }
                }
            }
            JsValue::Object(map) => {
                for v in map.values() {
                    self.collect_literal_paths(v, node, seen);
                }
            }
            JsValue::List(list) => {
                for v in list {
                    self.collect_literal_paths(v, node, seen);
                }
            }
            _ => {}
        }
    }

    fn check_node(&mut self, value: &JsValue, node_id: &str) {
        let Some(obj) = value.as_object() else {
            return;
        };
        let node_type = obj.get("type").and_then(|v| v.as_str()).unwrap_or("");

        for key in ["background", "music", "sfx", "cg"] {
            self.check_resource_field(obj, key, node_id);
        }

        if let Some(character) = obj.get("character").and_then(|v| v.as_str()) {
            let expression = obj.get("expression").and_then(|v| v.as_str());
            self.check_character_ref(character, expression, node_id);
        }
        if let Some(entries) = obj.get("characters").and_then(|v| v.as_list()) {
            for entry in entries {
                match entry {
                    JsValue::Str(id) => self.check_character_ref(id, None, node_id),
                    JsValue::Object(_) => {
                        if let Some(id) = entry
                            .get("id")
                            .and_then(|v| v.as_str())
                            .or_else(|| entry.get("character").and_then(|v| v.as_str()))
                        {
                            let expression = entry.get("expression").and_then(|v| v.as_str());
                            self.check_character_ref(id, expression, node_id);
                        }
                    }
                    _ => {}
                }
            }
        }

        match (node_type, obj.get("action").and_then(|v| v.as_str())) {
            ("audio", Some("music")) => {
                if let Some(JsValue::Str(res)) = obj.get("resource") {
                    self.check_id("music", "music", res, node_id);
                }
            }
            ("audio", Some("sound")) => {
                if let Some(JsValue::Str(res)) = obj.get("resource") {
                    self.check_id("sounds", "sound", res, node_id);
                }
            }
            ("cg", _) => {
                if let Some(JsValue::Str(res)) = obj
                    .get("resource")
                    .or_else(|| obj.get("cg"))
                    .or_else(|| obj.get("image"))
                {
                    self.check_id("cg", "CG", res, node_id);
                }
            }
            _ => {}
        }

        if let Some(options) = obj.get("options").and_then(|v| v.as_list()).cloned() {
            for option in &options {
                self.check_node(option, node_id);
            }
        }

        let mut seen = BTreeSet::new();
        self.collect_literal_paths(value, node_id, &mut seen);
    }

    fn check_story(&mut self, story: &JsValue) {
        let Some(nodes) = story.get("nodes").and_then(|v| v.as_object()).cloned() else {
            self.warn("story.js has no \"nodes\" object");
            return;
        };
        for (id, node) in &nodes {
            self.check_node(node, id);
        }
    }
}

/// Validate definitions/story references for the project at `root`.
/// Returns human-readable warnings (empty when everything resolves).
pub fn validate_project_resources(root: &Path) -> Vec<String> {
    let mut validator = Validator {
        root,
        definitions: None,
        warnings: Vec::new(),
    };

    let definitions_path = root.join("definitions.js");
    if definitions_path.is_file() {
        match std::fs::read_to_string(&definitions_path) {
            Ok(src) => match parse_assigned_object(&src) {
                Ok(defs) => validator.definitions = Some(defs),
                Err(e) => validator.warn(format!("Could not parse definitions.js: {e}")),
            },
            Err(e) => validator.warn(format!("Could not read definitions.js: {e}")),
        }
    }

    validator.check_definitions();

    let story_path = root.join("story.js");
    if story_path.is_file() {
        match std::fs::read_to_string(&story_path) {
            Ok(src) => match parse_assigned_object(&src) {
                Ok(story) => validator.check_story(&story),
                Err(e) => validator.warn(format!("Could not parse story.js: {e}")),
            },
            Err(e) => validator.warn(format!("Could not read story.js: {e}")),
        }
    }

    validator.warnings
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tine-defs-test-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn parses_nested_definitions() {
        let src = r#"// comment with = sign inside
        window.novelDefinitions = {
          characters: { sayori: { name: "Sayori", defaultExpression: "normal",
            expressions: { normal: "assets/characters/sayori/normal.png" } } },
          backgrounds: { classroom: "assets/backgrounds/classroom.png" },
        };"#;
        let value = parse_assigned_object(src).unwrap();
        assert_eq!(
            value
                .get("characters")
                .and_then(|c| c.get("sayori"))
                .and_then(|s| s.get("name"))
                .and_then(|n| n.as_str()),
            Some("Sayori")
        );
    }

    #[test]
    fn reports_missing_files_and_unknown_references() {
        let root = temp_root("bad");
        std::fs::create_dir_all(root.join("assets/characters/sayori")).unwrap();
        std::fs::write(root.join("assets/characters/sayori/normal.png"), b"x").unwrap();
        std::fs::write(
            root.join("definitions.js"),
            r#"window.novelDefinitions = {
              characters: { sayori: { name: "Sayori", defaultExpression: "normal",
                expressions: { normal: "assets/characters/sayori/normal.png",
                               happy: "assets/characters/sayori/happy.png" } } },
              backgrounds: { classroom: "assets/backgrounds/classroom.png" },
              music: {}, sounds: {}, cg: {},
            };"#,
        )
        .unwrap();
        std::fs::write(
            root.join("story.js"),
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "scene", background: "gym", next: "b" },
              b: { type: "dialogue", character: "sayori", expression: "crying",
                   text: "oi", next: "end" },
              end: { type: "end" },
            } };"#,
        )
        .unwrap();

        let warnings = validate_project_resources(&root);
        let joined = warnings.join("\n");
        assert!(
            joined.contains("happy.png"),
            "missing sprite should warn:\n{joined}"
        );
        assert!(
            joined.contains("classroom.png"),
            "missing background should warn:\n{joined}"
        );
        assert!(joined.contains("Unknown background \"gym\""), "{joined}");
        assert!(joined.contains("unknown expression \"crying\""), "{joined}");
        assert!(joined.contains("Node: b"), "{joined}");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn complete_project_has_no_warnings() {
        let root = temp_root("ok");
        std::fs::create_dir_all(root.join("assets/characters/sayori")).unwrap();
        std::fs::create_dir_all(root.join("assets/backgrounds")).unwrap();
        std::fs::write(root.join("assets/characters/sayori/normal.png"), b"x").unwrap();
        std::fs::write(root.join("assets/backgrounds/classroom.png"), b"x").unwrap();
        std::fs::write(
            root.join("definitions.js"),
            r#"window.novelDefinitions = {
              characters: { sayori: { name: "Sayori", defaultExpression: "normal",
                expressions: { normal: "assets/characters/sayori/normal.png" } } },
              backgrounds: { classroom: "assets/backgrounds/classroom.png" },
              music: {}, sounds: {}, cg: {},
            };"#,
        )
        .unwrap();
        std::fs::write(
            root.join("story.js"),
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "scene", background: "classroom", next: "b" },
              b: { type: "dialogue", character: "sayori", text: "oi", next: "end" },
              end: { type: "end" },
            } };"#,
        )
        .unwrap();
        assert!(validate_project_resources(&root).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }
}
