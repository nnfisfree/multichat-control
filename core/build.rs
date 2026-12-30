// Official builds take the YouTube and Kick app keys from .env.local, see the README.

fn main() {
    let env_file = std::path::Path::new("../.env.local");
    println!("cargo:rerun-if-changed=../.env.local");

    // without this a new icon needs a cargo clean

    println!("cargo:rerun-if-changed=icons");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    if let Ok(text) = std::fs::read_to_string(env_file) {
        for line in text.lines() {
            let line = line.trim();
            if line.starts_with('#') {
                continue;
            }
            let Some((key, value)) = line.split_once('=') else { continue };
            let name = key.trim();
            let value = value.trim().trim_matches('"');
            if !value.is_empty() && name.chars().all(|c| c.is_ascii_uppercase() || c == '_') {
                println!("cargo:rustc-env=NNF_{name}={value}");
            }
        }
    }
    tauri_build::build()
}
