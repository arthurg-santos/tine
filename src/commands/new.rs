use anyhow::Result;

use crate::template::generator::generate_project;

pub fn run(name: &str) -> Result<()> {
    let cwd = std::env::current_dir()?;
    let dest = cwd.join(name);
    let config = generate_project(name, &dest)?;
    println!(
        "Created TINE project '{}' in {}",
        config.name,
        dest.display()
    );
    println!();
    println!("Next steps:");
    println!("  cd {}", shell_quote(name));
    println!("  # edit index.html, style.css and script.js");
    println!("  tine run     # run the desktop app in dev mode");
    println!("  tine build   # produce desktop installers in src-tauri/target/release/bundle");
    Ok(())
}

fn shell_quote(name: &str) -> String {
    if name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        name.to_string()
    } else {
        format!("'{}'", name.replace('\'', "'\\''"))
    }
}
