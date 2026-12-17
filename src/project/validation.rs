use anyhow::{bail, Result};

const WINDOWS_RESERVED: &[&str] = &[
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// Validate a project name supplied to `tine new` or stored in `tine.json`.
/// Runs on Windows and Linux names alike, so a project created on one
/// platform never becomes invalid on the other.
pub fn validate_project_name(name: &str) -> Result<()> {
    if name.is_empty() {
        bail!("project name must not be empty");
    }
    if name.chars().count() > 64 {
        bail!("project name must be at most 64 characters long");
    }
    if name != name.trim() {
        bail!("project name must not start or end with whitespace");
    }
    if name == "." || name == ".." {
        bail!("project name must not be '.' or '..'");
    }
    if name.starts_with('.') || name.starts_with('-') {
        bail!("project name must not start with '.' or '-'");
    }
    if name.ends_with('.') {
        bail!("project name must not end with '.'");
    }
    for c in name.chars() {
        if c == '/' || c == '\\' || c.is_control() {
            bail!("project name must not contain '/', '\\' or control characters");
        }
        if !(c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' || c == '.') {
            bail!("project name contains unsupported character '{c}'");
        }
    }
    let base = name.split('.').next().unwrap_or(name).to_lowercase();
    if WINDOWS_RESERVED.contains(&base.as_str()) {
        bail!("'{name}' is a reserved device name on Windows");
    }
    Ok(())
}

/// Turn a project name into a lowercase slug usable as a Cargo package name
/// segment and as the last segment of the bundle identifier.
pub fn slugify(name: &str) -> String {
    let mut slug = String::new();
    let mut last_was_separator = true; // also trims leading separators
    for c in name.chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
            last_was_separator = false;
        } else if !last_was_separator {
            slug.push('-');
            last_was_separator = true;
        }
    }
    while slug.ends_with('-') {
        slug.pop();
    }
    if slug.is_empty() {
        slug.push_str("app");
    }
    if slug
        .chars()
        .next()
        .map(|c| c.is_ascii_digit())
        .unwrap_or(false)
    {
        slug = format!("app-{slug}");
    }
    slug.truncate(48);
    while slug.ends_with('-') {
        slug.pop();
    }
    slug
}

pub fn identifier_for_slug(slug: &str) -> String {
    format!("com.tine.{slug}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_normal_names() {
        assert!(validate_project_name("MyNovel").is_ok());
        assert!(validate_project_name("My Novel 2").is_ok());
    }

    #[test]
    fn rejects_paths_and_reserved_names() {
        assert!(validate_project_name("../evil").is_err());
        assert!(validate_project_name("a/b").is_err());
        assert!(validate_project_name("CON").is_err());
        assert!(validate_project_name("con.txt").is_err());
        assert!(validate_project_name("").is_err());
        assert!(validate_project_name("trailing.").is_err());
    }

    #[test]
    fn slugifies() {
        assert_eq!(slugify("My Novel!"), "my-novel");
        assert_eq!(slugify("2 Cool"), "app-2-cool");
        assert_eq!(identifier_for_slug("my-novel"), "com.tine.my-novel");
    }
}
