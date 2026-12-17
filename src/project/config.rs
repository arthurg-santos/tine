use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProjectConfig {
    pub name: String,
    pub version: String,
    pub identifier: String,
    pub window: WindowConfig,
    pub build: BuildConfig,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WindowConfig {
    pub title: String,
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_true")]
    pub resizable: bool,
    #[serde(default)]
    pub fullscreen: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BuildConfig {
    /// Directory, inside the project root, that receives the staged web
    /// assets before packaging. Must be a single relative directory name.
    #[serde(rename = "frontendDist", default = "default_frontend_dist")]
    pub frontend_dist: String,
}

fn default_true() -> bool {
    true
}

fn default_frontend_dist() -> String {
    "dist".to_string()
}

impl ProjectConfig {
    pub fn new(name: String, identifier: String) -> Self {
        Self {
            window: WindowConfig {
                title: name.clone(),
                width: 1280,
                height: 720,
                resizable: true,
                fullscreen: false,
            },
            build: BuildConfig {
                frontend_dist: default_frontend_dist(),
            },
            name,
            version: "0.1.0".to_string(),
            identifier,
        }
    }

    pub fn validate(&self) -> Result<()> {
        crate::project::validation::validate_project_name(&self.name)
            .map_err(|e| anyhow::anyhow!("invalid project name in tine.json: {e}"))?;
        validate_version(&self.version)?;
        validate_identifier(&self.identifier)?;
        if self.window.title.trim().is_empty() {
            bail!("window.title must not be empty");
        }
        if !(100..=16384).contains(&self.window.width) {
            bail!(
                "window.width must be between 100 and 16384, got {}",
                self.window.width
            );
        }
        if !(100..=16384).contains(&self.window.height) {
            bail!(
                "window.height must be between 100 and 16384, got {}",
                self.window.height
            );
        }
        validate_frontend_dist(&self.build.frontend_dist)?;
        Ok(())
    }
}

pub fn validate_version(version: &str) -> Result<()> {
    let parts: Vec<&str> = version.split('.').collect();
    if parts.len() != 3 {
        bail!("version must have the form MAJOR.MINOR.PATCH, got '{version}'");
    }
    for part in parts {
        if part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()) {
            bail!("version components must be non-negative integers, got '{version}'");
        }
        if part.len() > 1 && part.starts_with('0') {
            bail!("version components must not have leading zeroes, got '{version}'");
        }
    }
    Ok(())
}

pub fn validate_identifier(identifier: &str) -> Result<()> {
    let segments: Vec<&str> = identifier.split('.').collect();
    if segments.len() < 2 {
        bail!("identifier must contain at least two dot-separated segments, got '{identifier}'");
    }
    for segment in &segments {
        if segment.is_empty() || segment.len() > 63 {
            bail!("identifier segment '{segment}' must be 1 to 63 characters long");
        }
        let mut chars = segment.chars();
        let first = chars.next().unwrap();
        if !first.is_ascii_alphabetic() {
            bail!("identifier segment '{segment}' must start with a letter");
        }
        if !chars.all(|c| c.is_ascii_alphanumeric() || c == '-') || segment.ends_with('-') {
            bail!(
                "identifier segment '{segment}' may only contain letters, digits and hyphens, and must not end with a hyphen"
            );
        }
    }
    Ok(())
}

pub fn validate_frontend_dist(value: &str) -> Result<()> {
    if value.is_empty()
        || value == "."
        || value == ".."
        || value.contains('/')
        || value.contains('\\')
        || value.contains(':')
    {
        bail!(
            "build.frontendDist must be a single relative directory name such as 'dist', got '{value}'"
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid() -> ProjectConfig {
        ProjectConfig::new("MyNovel".into(), "com.tine.mynovel".into())
    }

    #[test]
    fn accepts_default_config() {
        assert!(valid().validate().is_ok());
    }

    #[test]
    fn rejects_bad_version() {
        let mut c = valid();
        c.version = "1.0".into();
        assert!(c.validate().is_err());
        c.version = "01.0.0".into();
        assert!(c.validate().is_err());
    }

    #[test]
    fn rejects_bad_identifier() {
        let mut c = valid();
        c.identifier = "nodots".into();
        assert!(c.validate().is_err());
        c.identifier = "1com.tine.app".into();
        assert!(c.validate().is_err());
        c.identifier = "com.tine.-app".into();
        assert!(c.validate().is_err());
    }

    #[test]
    fn rejects_bad_window_and_dist() {
        let mut c = valid();
        c.window.width = 0;
        assert!(c.validate().is_err());
        let mut c = valid();
        c.build.frontend_dist = "../outside".into();
        assert!(c.validate().is_err());
    }
}
