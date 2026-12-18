//! Validation of `definitions.js`/`story.js` resource references.
//!
//! The validator parses the plain-JavaScript object subset used by both
//! files (objects, arrays, strings, numbers, booleans, null) and reports
//! structured diagnostics: syntax errors, unknown node types/properties,
//! dangling node references, undefined characters/expressions/resources,
//! missing asset files, unreachable nodes and unused definitions.
//!
//! `tine build` prints every diagnostic as a warning and continues;
//! `tine validate` separates errors from warnings and fails with exit
//! code 2 when any error is present. Validation never writes to the
//! project.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Severity {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Diagnostic {
    pub severity: Severity,
    pub file: &'static str,
    pub node: Option<String>,
    pub property: Option<String>,
    pub message: String,
}

impl Diagnostic {
    fn error(file: &'static str, message: impl Into<String>) -> Self {
        Self {
            severity: Severity::Error,
            file,
            node: None,
            property: None,
            message: message.into(),
        }
    }
    fn warning(file: &'static str, message: impl Into<String>) -> Self {
        Self {
            severity: Severity::Warning,
            file,
            node: None,
            property: None,
            message: message.into(),
        }
    }
    fn at_node(
        severity: Severity,
        file: &'static str,
        node: &str,
        property: Option<&str>,
        message: impl Into<String>,
    ) -> Self {
        Self {
            severity,
            file,
            node: Some(node.to_string()),
            property: property.map(|p| p.to_string()),
            message: message.into(),
        }
    }
}

impl fmt::Display for Diagnostic {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.file)?;
        if let Some(node) = &self.node {
            write!(f, " — node \"{node}\"")?;
        }
        if let Some(property) = &self.property {
            write!(f, " property \"{property}\"")?;
        }
        write!(f, ": {}", self.message)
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

    fn line_col(&self) -> (usize, usize) {
        let mut line = 1;
        let mut col = 1;
        for c in &self.chars[..self.pos.min(self.chars.len())] {
            if *c == '\n' {
                line += 1;
                col = 1;
            } else {
                col += 1;
            }
        }
        (line, col)
    }

    fn fail(&self, msg: &str) -> String {
        let (line, col) = self.line_col();
        format!("{msg} at line {line}, column {col}")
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
        let quote = self
            .bump()
            .ok_or_else(|| self.fail("unterminated string"))?;
        let mut out = String::new();
        loop {
            match self.bump() {
                None => return Err(self.fail("unterminated string")),
                Some(c) if c == quote => return Ok(out),
                Some('\\') => match self.bump() {
                    Some('n') => out.push('\n'),
                    Some('t') => out.push('\t'),
                    Some('r') => out.push('\r'),
                    Some(other) => out.push(other),
                    None => return Err(self.fail("unterminated escape")),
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
                                return Err(self.fail("expected ':' in object"));
                            }
                            let value = self.parse_value()?;
                            map.insert(key, value);
                        }
                        Some(c) if c.is_ascii_alphabetic() || c == '_' || c == '$' => {
                            let key = self.parse_bare();
                            self.skip_ws_and_comments();
                            if self.bump() != Some(':') {
                                return Err(self.fail("expected ':' in object"));
                            }
                            let value = self.parse_value()?;
                            map.insert(key, value);
                        }
                        _ => return Err(self.fail("unexpected token in object")),
                    }
                    self.skip_ws_and_comments();
                    match self.peek() {
                        Some(',') => {
                            self.pos += 1;
                        }
                        Some('}') => {}
                        _ => return Err(self.fail("expected ',' or '}' in object")),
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
            None => Err(self.fail("unexpected end of input")),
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
            None => return Err(parser.fail("no assignment found")),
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

const COMMON_PROPS: &[&str] = &[
    "type",
    "set",
    "if",
    "background",
    "characters",
    "music",
    "sfx",
    "cg",
    "transition",
];

fn allowed_props(node_type: &str) -> Vec<&'static str> {
    let mut props: Vec<&'static str> = COMMON_PROPS.to_vec();
    props.extend(match node_type {
        "dialogue" => &["character", "text", "next", "expression"][..],
        "choice" => &["options", "text"][..],
        "if" => &["condition", "then", "else", "true", "false"][..],
        "set" | "jump" | "scene" | "character" | "audio" | "cg" => &[
            "next",
            "action",
            "character",
            "id",
            "expression",
            "position",
            "sprite",
            "image",
            "src",
            "resource",
            "volume",
            "loop",
        ][..],
        "end" => &["text", "ending", "character"][..],
        _ => &["next"][..],
    });
    props
}

struct Validator<'a> {
    root: &'a Path,
    definitions: Option<JsValue>,
    diagnostics: Vec<Diagnostic>,
    referenced: BTreeMap<&'static str, BTreeSet<String>>,
    edges: BTreeMap<String, Vec<String>>,
}

impl<'a> Validator<'a> {
    fn err(&mut self, d: Diagnostic) {
        self.diagnostics.push(d);
    }

    fn err_node(&mut self, node: &str, property: Option<&str>, message: impl Into<String>) {
        self.diagnostics.push(Diagnostic::at_node(
            Severity::Error,
            "story.js",
            node,
            property,
            message,
        ));
    }

    fn warn_node(&mut self, node: &str, property: Option<&str>, message: impl Into<String>) {
        self.diagnostics.push(Diagnostic::at_node(
            Severity::Warning,
            "story.js",
            node,
            property,
            message,
        ));
    }

    fn section(&self, name: &str) -> Option<&BTreeMap<String, JsValue>> {
        self.definitions
            .as_ref()
            .and_then(|d| d.get(name))
            .and_then(|v| v.as_object())
    }

    fn section_has(&self, section: &str, id: &str) -> bool {
        self.section(section)
            .map(|map| map.contains_key(id))
            .unwrap_or(false)
    }

    fn check_file(&mut self, label: &str, path: &str) {
        if path_invalid(path) {
            self.err(Diagnostic::error(
                "definitions.js",
                format!(
                    "{label} references invalid path \"{path}\" (paths must be relative and stay inside the project)"
                ),
            ));
            return;
        }
        if !self.root.join(path).is_file() {
            self.err(Diagnostic::error(
                "definitions.js",
                format!("{label} references missing file \"{path}\""),
            ));
        }
    }

    fn check_definitions(&mut self) {
        let Some(defs) = self.definitions.clone() else {
            return;
        };
        let Some(top) = defs.as_object() else {
            self.err(Diagnostic::error(
                "definitions.js",
                "window.novelDefinitions must be an object",
            ));
            return;
        };
        for key in top.keys() {
            if !["characters", "backgrounds", "music", "sounds", "cg"].contains(&key.as_str()) {
                let mut d = Diagnostic::warning(
                    "definitions.js",
                    format!("Unknown top-level section \"{key}\" in window.novelDefinitions"),
                );
                d.property = Some(key.clone());
                self.err(d);
            }
        }
        if let Some(characters) = defs.get("characters").and_then(|v| v.as_object()) {
            for (id, def) in characters {
                let Some(def) = def.as_object() else {
                    self.err(Diagnostic::error(
                        "definitions.js",
                        format!("Character \"{id}\" must be an object with name/expressions"),
                    ));
                    continue;
                };
                if !matches!(def.get("name"), Some(JsValue::Str(_))) {
                    let mut d = Diagnostic::warning(
                        "definitions.js",
                        format!("Character \"{id}\" has no \"name\" in definitions.js"),
                    );
                    d.property = Some(format!("characters.{id}.name"));
                    self.err(d);
                }
                let expressions = def
                    .get("expressions")
                    .and_then(|v| v.as_object())
                    .cloned()
                    .unwrap_or_default();
                if let Some(default) = def.get("defaultExpression").and_then(|v| v.as_str()) {
                    if !expressions.contains_key(default) {
                        self.err(Diagnostic::error(
                            "definitions.js",
                            format!(
                                "Character \"{id}\" references an unknown default expression \"{default}\""
                            ),
                        ));
                    }
                }
                for (expr, path) in &expressions {
                    if let Some(path) = path.as_str() {
                        let label = format!("Character \"{id}\" expression \"{expr}\"");
                        self.check_file(&label, path);
                    } else {
                        self.err(Diagnostic::error(
                            "definitions.js",
                            format!("Character \"{id}\" expression \"{expr}\" must be a file path string"),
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
                        self.err(Diagnostic::error(
                            "definitions.js",
                            format!("{label} \"{id}\" must be a file path string"),
                        ));
                    }
                }
            }
        }
    }

    fn record_ref(&mut self, section: &'static str, id: &str) {
        self.referenced
            .entry(section)
            .or_default()
            .insert(id.to_string());
    }

    fn check_id(&mut self, section: &'static str, label: &str, id: &str, node: &str) {
        if id.is_empty() || is_path_like(id) || self.definitions.is_none() {
            return;
        }
        self.record_ref(section, id);
        if !self.section_has(section, id) {
            self.err_node(node, Some(section), format!("Unknown {label} \"{id}\""));
        }
    }

    fn check_character_ref(&mut self, character: &str, expression: Option<&str>, node: &str) {
        if character.is_empty() || character.contains(' ') || is_path_like(character) {
            return;
        }
        if self.definitions.is_none() {
            return;
        }
        self.record_ref("characters", character);
        if !self.section_has("characters", character) {
            self.err_node(
                node,
                Some("character"),
                format!("Unknown character \"{character}\""),
            );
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
                self.err_node(
                    node,
                    Some("expression"),
                    format!(
                        "Character \"{character}\" references an unknown expression \"{expr}\"."
                    ),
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
            Some(JsValue::Bare(s)) if s == "null" => {
                // Explicit null (stop music / hide CG) is valid.
            }
            Some(_) => {
                self.err_node(
                    node,
                    Some(key),
                    format!(
                        "Property \"{key}\" must be a string id/path or an object with \"src\""
                    ),
                );
            }
            None => {}
        }
    }

    fn check_transition(&mut self, obj: &BTreeMap<String, JsValue>, node: &str, node_type: &str) {
        let Some(spec) = obj.get("transition") else {
            return;
        };
        // Scene vocabulary (none/fade/dissolve) plus character vocabulary
        // (instant/fade/slide-*); the runtime routes each type to the
        // subsystem it belongs to and warns on anything else.
        let valid = [
            "none",
            "fade",
            "dissolve",
            "instant",
            "slide-left",
            "slide-right",
            "slide-up",
            "slide-down",
        ];
        let character_only = |t: &str| {
            matches!(
                t,
                "instant" | "slide-left" | "slide-right" | "slide-up" | "slide-down"
            )
        };
        let check_context = |validator: &mut Self, t: &str| {
            if character_only(t) && node_type != "character" {
                validator.warn_node(
                    node,
                    Some("transition"),
                    format!(
                        "Transition type \"{t}\" only applies to \"character\" show/hide nodes"
                    ),
                );
            }
            if t == "dissolve" && !obj.contains_key("background") {
                validator.warn_node(
                    node,
                    Some("transition"),
                    "Transition type \"dissolve\" needs a \"background\" change to have an effect"
                        .to_string(),
                );
            }
        };
        match spec {
            JsValue::Str(s) | JsValue::Bare(s) => {
                if !valid.contains(&s.as_str()) {
                    self.err_node(
                        node,
                        Some("transition"),
                        format!("Unknown transition type \"{s}\""),
                    );
                } else {
                    check_context(self, s);
                }
            }
            JsValue::Object(inner) => {
                if let Some(t) = inner.get("type") {
                    match t.as_str() {
                        Some(s) if valid.contains(&s) => check_context(self, s),
                        Some(s) => self.err_node(
                            node,
                            Some("transition"),
                            format!("Unknown transition type \"{s}\""),
                        ),
                        None => self.err_node(
                            node,
                            Some("transition"),
                            "Transition \"type\" must be a string".to_string(),
                        ),
                    }
                }
                if let Some(duration) = inner.get("duration") {
                    let raw = duration.as_str();
                    let ok = raw
                        .and_then(|r| r.parse::<f64>().ok())
                        .map(|n| n >= 0.0)
                        .unwrap_or(false);
                    if !ok {
                        self.err_node(
                            node,
                            Some("transition"),
                            format!(
                                "Invalid transition duration \"{}\" (must be a non-negative number)",
                                raw.unwrap_or("<not a number>")
                            ),
                        );
                    }
                }
                for key in inner.keys() {
                    if !["type", "duration"].contains(&key.as_str()) {
                        self.warn_node(
                            node,
                            Some("transition"),
                            format!("Unknown transition property \"{key}\""),
                        );
                    }
                }
            }
            _ => self.err_node(
                node,
                Some("transition"),
                "Property \"transition\" must be a string or an object {type, duration}"
                    .to_string(),
            ),
        }
    }

    fn collect_literal_paths(&mut self, value: &JsValue, node: &str, seen: &mut BTreeSet<String>) {
        match value {
            JsValue::Str(s) | JsValue::Bare(s) if s.starts_with("assets/") => {
                if seen.insert(s.clone()) {
                    if path_invalid(s) {
                        self.err_node(node, None, format!("References invalid path \"{s}\""));
                    } else if !self.root.join(s).is_file() {
                        self.err_node(node, None, format!("References missing file \"{s}\""));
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

    fn string_field<'b>(
        &mut self,
        obj: &'b BTreeMap<String, JsValue>,
        key: &str,
        node: &str,
    ) -> Option<&'b str> {
        match obj.get(key) {
            None => None,
            Some(v) => match v.as_str() {
                Some(s) => Some(s),
                None => {
                    self.err_node(
                        node,
                        Some(key),
                        format!("Property \"{key}\" must be a string"),
                    );
                    None
                }
            },
        }
    }

    fn require_next(&mut self, obj: &BTreeMap<String, JsValue>, node: &str, severity: Severity) {
        match obj.get("next") {
            None => {
                let message = "Node has no \"next\" (dead end)".to_string();
                if severity == Severity::Error {
                    self.err_node(node, Some("next"), message);
                } else {
                    self.warn_node(node, Some("next"), message);
                }
            }
            Some(JsValue::Str(target)) => {
                self.edges
                    .entry(node.to_string())
                    .or_default()
                    .push(target.clone());
            }
            Some(_) => {
                self.err_node(
                    node,
                    Some("next"),
                    "Property \"next\" must be a node id string",
                );
            }
        }
    }

    fn check_node(&mut self, value: &JsValue, node_id: &str) {
        let Some(obj) = value.as_object() else {
            self.err_node(node_id, None, "Node must be an object".to_string());
            return;
        };
        let obj = obj.clone();
        let node_type = obj.get("type").and_then(|v| v.as_str()).unwrap_or("");
        let known_types = [
            "dialogue",
            "choice",
            "if",
            "set",
            "jump",
            "scene",
            "character",
            "audio",
            "cg",
            "end",
        ];
        if !obj.contains_key("type") {
            self.warn_node(
                node_id,
                Some("type"),
                "Node has no \"type\" (treated as \"dialogue\")".to_string(),
            );
        } else if !known_types.contains(&node_type) {
            self.err_node(
                node_id,
                Some("type"),
                format!("Unknown node type \"{node_type}\""),
            );
        }

        let allowed = allowed_props(node_type);
        for key in obj.keys() {
            if !allowed.contains(&key.as_str()) {
                self.warn_node(
                    node_id,
                    Some(key),
                    format!("Unknown property \"{key}\" for node type \"{node_type}\""),
                );
            }
        }

        for key in ["background", "music", "sfx", "cg"] {
            self.check_resource_field(&obj, key, node_id);
        }
        self.check_transition(&obj, node_id, node_type);
        if let Some(set) = obj.get("set") {
            if set.as_object().is_none() {
                self.err_node(
                    node_id,
                    Some("set"),
                    "Property \"set\" must be an object of variables",
                );
            }
        }
        if let Some(chars) = obj.get("characters") {
            match chars.as_list() {
                None => self.err_node(
                    node_id,
                    Some("characters"),
                    "Property \"characters\" must be a list".to_string(),
                ),
                Some(entries) => {
                    for entry in entries {
                        match entry {
                            JsValue::Str(id) => self.check_character_ref(id, None, node_id),
                            JsValue::Object(_) => {
                                if let Some(id) = entry
                                    .get("id")
                                    .and_then(|v| v.as_str())
                                    .or_else(|| entry.get("character").and_then(|v| v.as_str()))
                                {
                                    let expression =
                                        entry.get("expression").and_then(|v| v.as_str());
                                    self.check_character_ref(id, expression, node_id);
                                }
                            }
                            _ => self.err_node(
                                node_id,
                                Some("characters"),
                                "Character entries must be ids or objects".to_string(),
                            ),
                        }
                    }
                }
            }
        }

        match node_type {
            "dialogue" | "" => {
                if !obj.contains_key("text") {
                    self.warn_node(
                        node_id,
                        Some("text"),
                        "Dialogue node has no \"text\"".to_string(),
                    );
                } else {
                    self.string_field(&obj, "text", node_id);
                }
                if let Some(character) = obj.get("character").and_then(|v| v.as_str()) {
                    let expression = obj.get("expression").and_then(|v| v.as_str());
                    self.check_character_ref(character, expression, node_id);
                }
                self.require_next(&obj, node_id, Severity::Warning);
            }
            "choice" => {
                match obj.get("options").and_then(|v| v.as_list()).cloned() {
                    None => self.err_node(
                        node_id,
                        Some("options"),
                        "Choice node needs an \"options\" list".to_string(),
                    ),
                    Some(options) if options.is_empty() => self.err_node(
                        node_id,
                        Some("options"),
                        "Choice node \"options\" must not be empty".to_string(),
                    ),
                    Some(options) => {
                        for (index, option) in options.iter().enumerate() {
                            let label = format!("options[{index}]");
                            let Some(option_obj) = option.as_object() else {
                                self.err_node(
                                    node_id,
                                    Some("options"),
                                    format!("Choice {label} must be an object"),
                                );
                                continue;
                            };
                            let option_obj = option_obj.clone();
                            if !option_obj.contains_key("text") {
                                self.err_node(
                                    node_id,
                                    Some("options"),
                                    format!("Choice {label} has no \"text\""),
                                );
                            }
                            match option_obj.get("next") {
                                None => self.err_node(
                                    node_id,
                                    Some("options"),
                                    format!("Choice {label} has no \"next\""),
                                ),
                                Some(JsValue::Str(target)) => {
                                    self.edges
                                        .entry(node_id.to_string())
                                        .or_default()
                                        .push(target.clone());
                                }
                                Some(_) => self.err_node(
                                    node_id,
                                    Some("next"),
                                    format!("Choice {label} \"next\" must be a node id string"),
                                ),
                            }
                            // Options may carry stage fields of their own.
                            for key in ["background", "music", "sfx", "cg"] {
                                self.check_resource_field(&option_obj, key, node_id);
                            }
                            self.check_transition(&option_obj, node_id, "choice");
                            if let Some(set) = option_obj.get("set") {
                                if set.as_object().is_none() {
                                    self.err_node(
                                        node_id,
                                        Some("set"),
                                        "Choice option \"set\" must be an object of variables"
                                            .to_string(),
                                    );
                                }
                            }
                            if let Some(entries) =
                                option_obj.get("characters").and_then(|v| v.as_list())
                            {
                                for entry in entries {
                                    match entry {
                                        JsValue::Str(id) => {
                                            self.check_character_ref(id, None, node_id)
                                        }
                                        JsValue::Object(_) => {
                                            if let Some(id) = entry
                                                .get("id")
                                                .and_then(|v| v.as_str())
                                                .or_else(|| {
                                                    entry.get("character").and_then(|v| v.as_str())
                                                })
                                            {
                                                let expression = entry
                                                    .get("expression")
                                                    .and_then(|v| v.as_str());
                                                self.check_character_ref(id, expression, node_id);
                                            }
                                        }
                                        _ => {}
                                    }
                                }
                            }
                        }
                    }
                }
            }
            "if" => {
                if !obj.contains_key("condition") {
                    self.err_node(
                        node_id,
                        Some("condition"),
                        "\"if\" node needs a \"condition\"",
                    );
                } else {
                    self.string_field(&obj, "condition", node_id);
                }
                let then_target = obj
                    .get("then")
                    .or_else(|| obj.get("true"))
                    .and_then(|v| v.as_str());
                let else_target = obj
                    .get("else")
                    .or_else(|| obj.get("false"))
                    .and_then(|v| v.as_str());
                if then_target.is_none() {
                    self.err_node(node_id, Some("then"), "\"if\" node needs a \"then\" branch");
                }
                if else_target.is_none() {
                    self.err_node(
                        node_id,
                        Some("else"),
                        "\"if\" node needs an \"else\" branch",
                    );
                }
                for (prop, target) in [("then", then_target), ("else", else_target)] {
                    if let Some(target) = target {
                        self.edges
                            .entry(node_id.to_string())
                            .or_default()
                            .push(target.to_string());
                        let _ = prop;
                    }
                }
            }
            "set" | "jump" | "scene" => {
                if node_type == "scene" && !obj.contains_key("background") {
                    self.warn_node(
                        node_id,
                        Some("background"),
                        "\"scene\" node has no \"background\"".to_string(),
                    );
                }
                self.require_next(&obj, node_id, Severity::Error);
            }
            "character" => {
                let action = obj.get("action").and_then(|v| v.as_str()).unwrap_or("show");
                if !["show", "hide", "expression"].contains(&action) {
                    self.err_node(
                        node_id,
                        Some("action"),
                        format!("Unknown character action \"{action}\""),
                    );
                }
                let character = obj.get("character").and_then(|v| v.as_str());
                if action != "hide" && character.is_none() {
                    self.err_node(
                        node_id,
                        Some("character"),
                        format!(
                            "\"character\" node with action \"{action}\" needs a \"character\""
                        ),
                    );
                }
                if let Some(character) = character {
                    let expression = obj.get("expression").and_then(|v| v.as_str());
                    self.check_character_ref(character, expression, node_id);
                }
                self.require_next(&obj, node_id, Severity::Error);
            }
            "audio" => {
                let action = obj
                    .get("action")
                    .and_then(|v| v.as_str())
                    .unwrap_or("music");
                match action {
                    "music" => match obj.get("resource") {
                        None => self.err_node(
                            node_id,
                            Some("resource"),
                            "\"audio\" music node needs a \"resource\"".to_string(),
                        ),
                        Some(JsValue::Str(res)) => self.check_id("music", "music", res, node_id),
                        Some(_) => self.err_node(
                            node_id,
                            Some("resource"),
                            "\"resource\" must be a music id string or null".to_string(),
                        ),
                    },
                    "sound" => match obj.get("resource") {
                        Some(JsValue::Str(res)) if !res.is_empty() => {
                            self.check_id("sounds", "sound", res, node_id)
                        }
                        _ => self.err_node(
                            node_id,
                            Some("resource"),
                            "\"audio\" sound node needs a \"resource\" id".to_string(),
                        ),
                    },
                    "stop" => {}
                    other => self.err_node(
                        node_id,
                        Some("action"),
                        format!("Unknown audio action \"{other}\""),
                    ),
                }
                self.require_next(&obj, node_id, Severity::Error);
            }
            "cg" => {
                let action = obj.get("action").and_then(|v| v.as_str()).unwrap_or("show");
                match action {
                    "show" => match obj
                        .get("resource")
                        .or_else(|| obj.get("cg"))
                        .or_else(|| obj.get("image"))
                    {
                        Some(JsValue::Str(res)) if !res.is_empty() => {
                            self.check_id("cg", "CG", res, node_id)
                        }
                        _ => self.err_node(
                            node_id,
                            Some("resource"),
                            "\"cg\" show node needs a \"resource\" id".to_string(),
                        ),
                    },
                    "hide" => {}
                    other => self.err_node(
                        node_id,
                        Some("action"),
                        format!("Unknown cg action \"{other}\""),
                    ),
                }
                self.require_next(&obj, node_id, Severity::Error);
            }
            "end" => {}
            _ => {}
        }

        // Choice options recurse above as pseudo-nodes of the same id; their
        // own literal asset paths are still collected here from the parent.
        let mut seen = BTreeSet::new();
        self.collect_literal_paths(value, node_id, &mut seen);
    }

    fn check_story(&mut self, story: &JsValue) {
        let Some(nodes) = story.get("nodes").and_then(|v| v.as_object()).cloned() else {
            self.err(Diagnostic::error(
                "story.js",
                "story.js has no \"nodes\" object",
            ));
            return;
        };
        if nodes.is_empty() {
            self.err(Diagnostic::error(
                "story.js",
                "story.js \"nodes\" must not be empty",
            ));
            return;
        }

        let start = match story.get("start").and_then(|v| v.as_str()) {
            Some(start) => Some(start.to_string()),
            None => {
                let mut d = Diagnostic::error("story.js", "story.start must name the first node");
                d.property = Some("start".to_string());
                self.err(d);
                None
            }
        };
        if let Some(start) = &start {
            if !nodes.contains_key(start) {
                let mut d = Diagnostic::error(
                    "story.js",
                    format!("Start node \"{start}\" does not exist in story.nodes"),
                );
                d.property = Some("start".to_string());
                self.err(d);
            }
        }

        for (id, node) in &nodes {
            self.check_node(node, id);
        }

        // Dangling references.
        let node_ids: BTreeSet<&str> = nodes.keys().map(|k| k.as_str()).collect();
        let edges = std::mem::take(&mut self.edges);
        for (from, targets) in &edges {
            for target in targets {
                if !node_ids.contains(target.as_str()) {
                    // The referring property is reported by the node check;
                    // keep the generic field name here.
                    self.err_node(
                        from,
                        Some("next"),
                        format!("References nonexistent node \"{target}\""),
                    );
                }
            }
        }

        // Reachability from start.
        if let Some(start) = &start {
            if nodes.contains_key(start) {
                let mut reachable: BTreeSet<String> = BTreeSet::new();
                let mut stack = vec![start.clone()];
                while let Some(current) = stack.pop() {
                    if !reachable.insert(current.clone()) {
                        continue;
                    }
                    if let Some(targets) = edges.get(&current) {
                        for target in targets {
                            if nodes.contains_key(target) {
                                stack.push(target.clone());
                            }
                        }
                    }
                }
                for id in nodes.keys() {
                    if !reachable.contains(id) {
                        self.warn_node(
                            id,
                            None,
                            format!("Node \"{id}\" is unreachable from start node \"{start}\""),
                        );
                    }
                }
            }
        }
        // Definitions the story never uses.
        if self.definitions.is_some() {
            for (section, label) in [
                ("characters", "Character"),
                ("backgrounds", "Background"),
                ("music", "Music"),
                ("sounds", "Sound"),
                ("cg", "CG"),
            ] {
                let used = self.referenced.get(section).cloned().unwrap_or_default();
                if let Some(map) = self.section(section).cloned() {
                    for id in map.keys() {
                        if !used.contains(id) {
                            let mut d = Diagnostic::warning(
                                "definitions.js",
                                format!("{label} \"{id}\" is defined but never used in story.js"),
                            );
                            d.property = Some(format!("{section}.{id}"));
                            self.diagnostics.push(d);
                        }
                    }
                }
            }
        }
    }
}

/// Validate definitions/story references for the project at `root`.
/// Returns structured diagnostics (empty when everything resolves).
pub fn validate_project_detailed(root: &Path) -> Vec<Diagnostic> {
    let mut validator = Validator {
        root,
        definitions: None,
        diagnostics: Vec::new(),
        referenced: BTreeMap::new(),
        edges: BTreeMap::new(),
    };

    let definitions_path = root.join("definitions.js");
    if definitions_path.is_file() {
        match std::fs::read_to_string(&definitions_path) {
            Ok(src) => match parse_assigned_object(&src) {
                Ok(defs) => validator.definitions = Some(defs),
                Err(e) => validator.err(Diagnostic::error(
                    "definitions.js",
                    format!("Syntax error in definitions.js: {e}"),
                )),
            },
            Err(e) => validator.err(Diagnostic::error(
                "definitions.js",
                format!("Could not read definitions.js: {e}"),
            )),
        }
    }

    validator.check_definitions();

    let story_path = root.join("story.js");
    if story_path.is_file() {
        match std::fs::read_to_string(&story_path) {
            Ok(src) => match parse_assigned_object(&src) {
                Ok(story) => validator.check_story(&story),
                Err(e) => validator.err(Diagnostic::error(
                    "story.js",
                    format!("Syntax error in story.js: {e}"),
                )),
            },
            Err(e) => validator.err(Diagnostic::error(
                "story.js",
                format!("Could not read story.js: {e}"),
            )),
        }
    }

    validator.diagnostics
}

/// Validate definitions/story references for the project at `root`.
/// Returns human-readable warnings (empty when everything resolves).
/// Used by `tine build`, which reports every diagnostic without failing.
pub fn validate_project_resources(root: &Path) -> Vec<String> {
    validate_project_detailed(root)
        .iter()
        .map(|d| d.to_string())
        .collect()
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

    fn write(root: &Path, rel: &str, content: &str) {
        let path = root.join(rel);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, content).unwrap();
    }

    const DEFS: &str = r#"window.novelDefinitions = {
      characters: { sayori: { name: "Sayori", defaultExpression: "normal",
        expressions: { normal: "assets/characters/sayori/normal.png",
                       happy: "assets/characters/sayori/happy.png" } } },
      backgrounds: { classroom: "assets/backgrounds/classroom.png" },
      music: { main_theme: "assets/music/main.ogg" }, sounds: {}, cg: {},
    };"#;

    fn project_with(tag: &str, story: &str) -> PathBuf {
        let root = temp_root(tag);
        write(&root, "assets/characters/sayori/normal.png", "x");
        write(&root, "assets/backgrounds/classroom.png", "x");
        write(&root, "definitions.js", DEFS);
        write(&root, "story.js", story);
        root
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
        let root = project_with(
            "bad",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "scene", background: "gym", next: "b" },
              b: { type: "dialogue", character: "sayori", expression: "crying",
                   text: "oi", next: "end" },
              end: { type: "end" },
            } };"#,
        );
        let warnings = validate_project_resources(&root);
        let joined = warnings.join("\n");
        assert!(
            joined.contains("happy.png"),
            "missing sprite should warn:\n{joined}"
        );
        assert!(
            joined.contains("main.ogg"),
            "missing music should warn:\n{joined}"
        );
        assert!(joined.contains("Unknown background \"gym\""), "{joined}");
        assert!(joined.contains("unknown expression \"crying\""), "{joined}");
        assert!(joined.contains("node \"b\""), "{joined}");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn complete_project_has_no_warnings() {
        let root = temp_root("ok");
        write(&root, "assets/characters/sayori/normal.png", "x");
        write(&root, "assets/characters/sayori/happy.png", "x");
        write(&root, "assets/backgrounds/classroom.png", "x");
        write(&root, "assets/music/main.ogg", "x");
        write(&root, "definitions.js", DEFS);
        write(
            &root,
            "story.js",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "scene", background: "classroom", next: "b",
                   music: "main_theme" },
              b: { type: "dialogue", character: "sayori", text: "oi", next: "end" },
              end: { type: "end" },
            } };"#,
        );
        assert!(validate_project_resources(&root).is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn detailed_diagnostics_classify_errors_and_warnings() {
        let root = project_with(
            "detailed",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "dialogue", character: "sayori", text: "oi",
                   next: "missing_node", bogus: 1 },
              ghost: { type: "dialogue", character: "sayori", text: "boo", next: "a" },
              end: { type: "end" },
            } };"#,
        );
        let diags = validate_project_detailed(&root);
        let errors: Vec<&Diagnostic> = diags
            .iter()
            .filter(|d| d.severity == Severity::Error)
            .collect();
        let warnings: Vec<&Diagnostic> = diags
            .iter()
            .filter(|d| d.severity == Severity::Warning)
            .collect();
        assert!(
            errors
                .iter()
                .any(|d| d.message.contains("missing_node") && d.node.as_deref() == Some("a")),
            "dangling next must be an error on node a: {diags:?}"
        );
        assert!(
            warnings
                .iter()
                .any(|d| d.message.contains("Unknown property \"bogus\"")),
            "unknown property must warn: {diags:?}"
        );
        assert!(
            warnings.iter().any(|d| d.message.contains("unreachable")),
            "ghost node must warn as unreachable: {diags:?}"
        );
        assert!(
            warnings.iter().any(|d| d.message.contains("never used")),
            "unused definitions must warn: {diags:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn syntax_error_is_an_error_diagnostic_with_line() {
        let root = project_with(
            "syntax",
            "window.novelStory = {\n  start: \"a\",\n  nodes: { a: { type: \"end\" } \n};",
        );
        let diags = validate_project_detailed(&root);
        assert!(
            diags.iter().any(|d| d.severity == Severity::Error
                && d.file == "story.js"
                && d.message.contains("Syntax error")
                && d.message.contains("line")),
            "expected a located syntax error: {diags:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn invalid_node_type_and_missing_option_next_are_errors() {
        let root = project_with(
            "nodetype",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "teleport", next: "c" },
              c: { type: "choice", options: [{ text: "x" }] },
              end: { type: "end" },
            } };"#,
        );
        let diags = validate_project_detailed(&root);
        assert!(
            diags.iter().any(|d| d.severity == Severity::Error
                && d.message.contains("Unknown node type \"teleport\"")),
            "{diags:?}"
        );
        assert!(
            diags
                .iter()
                .any(|d| d.severity == Severity::Error && d.message.contains("has no \"next\"")),
            "{diags:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn invalid_transitions_are_errors() {
        let root = project_with(
            "badtransition",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "scene", background: "classroom",
                   transition: { type: "sparkle", duration: 400 }, next: "b" },
              b: { type: "scene", background: "classroom",
                   transition: { type: "fade", duration: -50 }, next: "end" },
              end: { type: "end" },
            } };"#,
        );
        let diags = validate_project_detailed(&root);
        assert!(
            diags.iter().any(|d| d.severity == Severity::Error
                && d.message.contains("Unknown transition type \"sparkle\"")
                && d.property.as_deref() == Some("transition")),
            "{diags:?}"
        );
        assert!(
            diags.iter().any(|d| d.severity == Severity::Error
                && d.message.contains("Invalid transition duration")),
            "{diags:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn character_transitions_validate_in_context() {
        let root = project_with(
            "charttransitions",
            r#"window.novelStory = { start: "a", nodes: {
              a: { type: "character", action: "show", character: "sayori",
                   transition: { type: "slide-left", duration: 500 }, next: "b" },
              b: { type: "dialogue", character: "sayori", text: "oi",
                   transition: "slide-up", next: "end" },
              end: { type: "end" },
            } };"#,
        );
        let diags = validate_project_detailed(&root);
        assert!(
            !diags
                .iter()
                .any(|d| d.severity == Severity::Error && d.message.contains("transition")),
            "valid character transition must not error: {diags:?}"
        );
        assert!(
            diags.iter().any(|d| d.severity == Severity::Warning
                && d.message.contains("only applies to \"character\"")),
            "slide on a dialogue node must warn: {diags:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
