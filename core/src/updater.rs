//! Updates from the project's GitHub releases. Only GitHub is contacted, and a download only gets
//! installed if it matches the SHA-256 GitHub publishes for it AND carries a signature made with the
//! release key (UPDATE_KEYS). The key never goes near GitHub, so even someone who gets into the
//! GitHub account can't push a fake update.
//!
//! The app is a single exe, so "installing" means: download the new exe next to the old one, swap
//! them (Windows lets you rename a running exe), start the new one and exit. The old exe gets
//! deleted on the next start.
//!
//! The Microsoft Store copy never updates itself: the Store does that, and Windows wouldn't let it
//! replace its own files anyway. There every command here answers "store" and does nothing.

use crate::paths::{data_dir, exe_dir};
use crate::storage::log;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;

const UPDATE_REPO: &str = "nnfisfree/multichat-control";
const FIRST_CHECK: Duration = Duration::from_secs(20);
/// Often enough that a new release shows up within minutes. That's 12 requests an hour, well under
/// the 60 GitHub allows per IP without a login. Checks send GitHub's ETag back, so an unchanged list
/// comes back as an empty "304 Not Modified" (it still counts toward the 60, but downloads nothing).
const CHECK_EVERY: Duration = Duration::from_secs(5 * 60);
const EXE: &str = "Multichat-Control.exe";

/// Public halves of the Ed25519 keys that sign releases (scripts/update-key.mjs). More than one so a
/// new key can be added a release before the old one is retired.
const UPDATE_KEYS: &[&str] = &["s0Dc6htv+xFvTVQSrwwdHXDJTuvoWpSHueWIODv3iSQ="];

/// What a release signature covers: the version and the exe's SHA-256. Signing the version too
/// means an old signed exe can't be passed off as a newer release.
fn signed_message(version: &str, sha256: &str) -> String {
    format!("MultichatControl update\n{version}\n{sha256}")
}

/// Checks a base64 signature (the release's .sig asset) against the built-in keys.
fn signature_ok(version: &str, sha256: &str, sig_b64: &str) -> bool {
    use aws_lc_rs::signature::{UnparsedPublicKey, ED25519};
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    let Ok(sig) = b64.decode(sig_b64.trim()) else { return false };
    let msg = signed_message(version, sha256);
    UPDATE_KEYS.iter().filter_map(|k| b64.decode(k).ok())
        .any(|k| UnparsedPublicKey::new(&ED25519, k).verify(msg.as_bytes(), &sig).is_ok())
}

struct Found { url: String, sha256: String, sig_url: String, version: String }

struct Updater {
    state: Value,
    found: Option<Found>,
    ready: Option<PathBuf>,
}

fn updater() -> &'static Mutex<Updater> {
    static U: std::sync::OnceLock<Mutex<Updater>> = std::sync::OnceLock::new();
    U.get_or_init(|| Mutex::new(Updater {
        state: json!({ "status": if crate::paths::store_package().is_some() { "store" } else { "idle" }, "current": env!("CARGO_PKG_VERSION") }),
        found: None,
        ready: None,
    }))
}

fn set(app: &AppHandle, patch: Value) -> Value {
    let mut u = updater().lock().unwrap();
    if let (Some(state), Some(p)) = (u.state.as_object_mut(), patch.as_object()) {
        for (k, v) in p {
            if v.is_null() { state.remove(k); } else { state.insert(k.clone(), v.clone()); }
        }
    }
    let s = u.state.clone();
    let _ = app.emit("update:state", &s);
    s
}

fn setting_bool(name: &str, default: bool) -> bool {
    std::fs::read_to_string(data_dir().join("settings.json")).ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v.get(name).and_then(Value::as_bool))
        .unwrap_or(default)
}

/// "0.2.1" or "v0.3.0-beta.1" split into comparable parts. A full release beats its pre-releases.
fn version_key(v: &str) -> (Vec<u64>, Option<String>) {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let (main, pre) = match v.split_once('-') { Some((m, p)) => (m, Some(p.to_string())), None => (v, None) };
    (main.split('.').map(|n| n.parse().unwrap_or(0)).collect(), pre)
}

fn newer(a: &str, b: &str) -> bool {
    let (x, xp) = version_key(a);
    let (y, yp) = version_key(b);
    for i in 0..3 {
        let (p, q) = (x.get(i).copied().unwrap_or(0), y.get(i).copied().unwrap_or(0));
        if p != q { return p > q; }
    }
    match (xp, yp) {
        (None, Some(_)) => true,
        (Some(p), Some(q)) => p > q,
        _ => false,
    }
}

/// The last release list GitHub sent, with its ETag, so an unchanged list doesn't have to be sent again.
fn cached() -> &'static Mutex<Option<(String, Vec<Value>)>> {
    static C: std::sync::OnceLock<Mutex<Option<(String, Vec<Value>)>>> = std::sync::OnceLock::new();
    C.get_or_init(|| Mutex::new(None))
}

/// The project's releases, newest first. Uses the cached copy when GitHub says nothing changed.
async fn releases() -> Result<Vec<Value>, String> {
    let etag = cached().lock().unwrap().as_ref().map(|(e, _)| e.clone());
    let mut req = http().get(format!("https://api.github.com/repos/{UPDATE_REPO}/releases?per_page=15"))
        .header("Accept", "application/vnd.github+json");
    if let Some(e) = &etag { req = req.header("If-None-Match", e); }
    let res = req.send().await.map_err(|e| e.to_string())?;
    if res.status().as_u16() == 304 {
        if let Some((_, list)) = cached().lock().unwrap().as_ref() { return Ok(list.clone()); }
    }
    if !res.status().is_success() {
        return Err(match res.status().as_u16() {
            404 => "No public releases found.".into(),
            403 | 429 => "GitHub is limiting update checks right now. Try again in a little while.".into(),
            n => format!("GitHub answered {n}."),
        });
    }
    let new_etag = res.headers().get("etag").and_then(|v| v.to_str().ok()).map(String::from);
    let list: Vec<Value> = res.json().await.map_err(|e| e.to_string())?;
    *cached().lock().unwrap() = new_etag.map(|e| (e, list.clone()));
    Ok(list)
}

fn http() -> reqwest::Client {
    reqwest::Client::builder().user_agent("multichat-control-updater").timeout(Duration::from_secs(20)).build().expect("http client")
}

async fn check(app: &AppHandle, manual: bool) -> Value {
    if crate::paths::store_package().is_some() {
        return set(app, json!({ "status": "store" }));
    }
    {
        let u = updater().lock().unwrap();
        let status = u.state["status"].as_str().unwrap_or("");
        if status == "downloading" || status == "ready" { return u.state.clone(); }
    }
    // background checks run every few minutes, so only a manual check shows "checking"
    if manual { set(app, json!({ "status": "checking", "error": null })); }
    let result: Result<Option<(Value, Found)>, String> = async {
        let releases = releases().await?;
        let pre = setting_bool("updatePrereleases", false);
        let current = env!("CARGO_PKG_VERSION");
        let newest = releases.into_iter()
            .filter(|r| !r["draft"].as_bool().unwrap_or(false) && (pre || !r["prerelease"].as_bool().unwrap_or(false)))
            .filter(|r| newer(r["tag_name"].as_str().unwrap_or(""), current))
            .max_by(|a, b| if newer(a["tag_name"].as_str().unwrap_or(""), b["tag_name"].as_str().unwrap_or("")) { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Less });
        let Some(r) = newest else { return Ok(None) };
        let asset = r["assets"].as_array().and_then(|a| a.iter().find(|x| x["name"].as_str().is_some_and(|n| n.to_ascii_lowercase().ends_with("-portable.exe")))).cloned();
        let sha = asset.as_ref().and_then(|a| a["digest"].as_str()).and_then(|d| d.strip_prefix("sha256:")).map(str::to_ascii_lowercase).filter(|s| s.len() == 64);
        let url = asset.as_ref().and_then(|a| a["browser_download_url"].as_str()).map(String::from);
        // the signature sits next to the exe as <exe name>.sig
        let sig_name = asset.as_ref().and_then(|a| a["name"].as_str()).map(|n| format!("{n}.sig").to_ascii_lowercase());
        let sig_url = r["assets"].as_array().and_then(|a| a.iter().find(|x| x["name"].as_str().map(str::to_ascii_lowercase) == sig_name))
            .and_then(|x| x["browser_download_url"].as_str()).map(String::from);
        let version = r["tag_name"].as_str().unwrap_or("").trim_start_matches(['v', 'V']).to_string();
        let info = json!({
            "version": version,
            "notes": r["body"].as_str().unwrap_or("").chars().take(20000).collect::<String>(),
            "page": r["html_url"],
            // only signed assets with a GitHub checksum are allowed to auto-install
            "canInstall": url.is_some() && sha.is_some() && sig_url.is_some(),
            "size": asset.as_ref().map(|a| a["size"].clone()).unwrap_or(Value::Null),
        });
        Ok(Some((info, Found { url: url.unwrap_or_default(), sha256: sha.unwrap_or_default(), sig_url: sig_url.unwrap_or_default(), version })))
    }.await;
    match result {
        Ok(None) => set(app, json!({ "status": "none", "info": null, "checkedAt": now_ms() })),
        Ok(Some((info, found))) => {
            log("update", &format!("found {}", info["version"].as_str().unwrap_or("?")));
            updater().lock().unwrap().found = Some(found);
            set(app, json!({ "status": "available", "info": info, "checkedAt": now_ms() }))
        }
        Err(e) => {
            log("update", &format!("check failed: {e}"));
            // background checks stay quiet (and keep a found update showing), only a manual check shows the error
            if manual { set(app, json!({ "status": "error", "error": e })) } else { updater().lock().unwrap().state.clone() }
        }
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[tauri::command]
pub fn update_state() -> Value {
    updater().lock().unwrap().state.clone()
}

#[tauri::command]
pub async fn update_check(app: AppHandle, manual: Option<bool>) -> Value {
    check(&app, manual.unwrap_or(true)).await
}

/// Checks shortly after start, then every few minutes, if auto-checks are on.
#[tauri::command]
pub fn update_start(app: AppHandle) {
    static STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) || crate::paths::store_package().is_some() { return; }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            if setting_bool("autoUpdate", true) {
                let _ = check(&app, false).await;
            }
            tokio::time::sleep(CHECK_EVERY).await;
        }
    });
}

fn fail(app: &AppHandle, msg: &str) -> Result<(), String> {
    log("update", msg);
    set(app, json!({ "status": "error", "error": msg }));
    Err(msg.to_string())
}

/// Downloads the new exe next to the current one and verifies it against GitHub's checksum and the
/// release signature.
#[tauri::command]
pub async fn update_download(app: AppHandle) -> Result<(), String> {
    if crate::paths::store_package().is_some() {
        return Err("The Microsoft Store keeps this copy up to date.".into());
    }
    let found = { updater().lock().unwrap().found.as_ref().map(|f| (f.url.clone(), f.sha256.clone(), f.sig_url.clone(), f.version.clone())) };
    let Some((url, sha, sig_url, version)) = found.filter(|(u, s, g, _)| !u.is_empty() && !s.is_empty() && !g.is_empty()) else {
        return fail(&app, "This update has to be installed from the download page.");
    };
    let target = exe_dir().join(format!("{EXE}.new"));
    if std::fs::write(&target, b"").is_err() {
        return fail(&app, "The app is in a protected folder, so it can't update itself. Use the download page, or move the app to a folder like Documents.");
    }
    set(&app, json!({ "status": "downloading", "progress": 0 }));
    let result: Result<(), String> = async {
        // the signature first: it's tiny, and without a good one there's no point downloading
        let sig = http().get(&sig_url).timeout(Duration::from_secs(60)).send().await.map_err(|e| e.to_string())?;
        if !sig.status().is_success() { return Err(format!("Download failed ({}).", sig.status().as_u16())); }
        let sig = sig.text().await.map_err(|e| e.to_string())?;
        if !signature_ok(&version, &sha, &sig) {
            return Err("This update isn't signed with the app's release key, so it wasn't installed.".into());
        }
        let mut res = http().get(&url).timeout(Duration::from_secs(600)).send().await.map_err(|e| e.to_string())?;
        if !res.status().is_success() { return Err(format!("Download failed ({}).", res.status().as_u16())); }
        let total = res.content_length().unwrap_or(0);
        let mut hash = Sha256::new();
        let mut bytes = Vec::with_capacity(total as usize);
        let mut shown = 0;
        while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
            hash.update(&chunk);
            bytes.extend_from_slice(&chunk);
            let pct = (bytes.len() as u64 * 100).checked_div(total).unwrap_or(0);
            if pct != shown { shown = pct; set(&app, json!({ "progress": pct })); }
        }
        let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if got != sha { return Err("The download doesn't match GitHub's checksum, so it was discarded.".into()); }
        std::fs::write(&target, &bytes).map_err(|e| e.to_string())
    }.await;
    match result {
        Ok(()) => {
            updater().lock().unwrap().ready = Some(target);
            log("update", "downloaded; checksum and signature verified");
            set(&app, json!({ "status": "ready", "progress": 100 }));
            Ok(())
        }
        Err(e) => {
            let _ = std::fs::remove_file(&target);
            fail(&app, &e)
        }
    }
}

/// Swaps in the new exe, starts it and exits. The engine flushes pending writes first.
#[tauri::command]
pub fn update_install(app: AppHandle) -> Result<(), String> {
    if crate::paths::store_package().is_some() {
        return Err("The Microsoft Store keeps this copy up to date.".into());
    }
    let Some(new) = updater().lock().unwrap().ready.clone() else { return Err("No update is ready.".into()) };
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let old = exe.with_extension("exe.old");
    let _ = std::fs::remove_file(&old);
    std::fs::rename(&exe, &old).map_err(|e| e.to_string())?;
    if let Err(e) = std::fs::rename(&new, &exe) {
        // put the current exe back so the app keeps working
        let _ = std::fs::rename(&old, &exe);
        return Err(e.to_string());
    }
    log("update", "installed; restarting");
    std::process::Command::new(&exe).spawn().map_err(|e| e.to_string())?;
    crate::window::request_quit(&app);
    Ok(())
}

#[tauri::command]
pub fn update_open_page(app: AppHandle) {
    let page = updater().lock().unwrap().state["info"]["page"].as_str().map(String::from)
        .unwrap_or_else(|| format!("https://github.com/{UPDATE_REPO}/releases"));
    if page.starts_with("https://github.com/") {
        let _ = app.opener().open_url(page, None::<&str>);
    }
}

/// Right after an update the old copy is still closing (saving chat history, closing connections)
/// when the new one starts. The app only runs once, so the new copy would see the old one, hand
/// over to it and quit, and then the old one quits too: nothing left running. So the new copy waits
/// for the old one first. The renamed old exe next to us only exists while that old copy runs
/// (every start deletes it), which is how we know. Works no matter which version did the update.
pub fn wait_for_previous() {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE, WAIT_TIMEOUT};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
        use windows_sys::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};
        let Ok(exe) = std::env::current_exe() else { return };
        if !exe.with_extension("exe.old").exists() {
            return;
        }
        let me = std::process::id();
        let name = exe.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        let started = std::time::Instant::now();
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE {
                return;
            }
            let mut e: PROCESSENTRY32W = std::mem::zeroed();
            e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut ok = Process32FirstW(snap, &mut e) != 0;
            while ok {
                let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
                // a process keeps the file name it was started with, even after the rename
                if e.th32ProcessID != me && String::from_utf16_lossy(&e.szExeFile[..len]).to_lowercase() == name {
                    let h = OpenProcess(PROCESS_SYNCHRONIZE, 0, e.th32ProcessID);
                    if !h.is_null() {
                        let left = 15_000u32.saturating_sub(started.elapsed().as_millis() as u32);
                        if WaitForSingleObject(h, left) == WAIT_TIMEOUT {
                            log("update", "the previous copy is still running after 15 s; starting anyway");
                        }
                        CloseHandle(h);
                    }
                }
                ok = Process32NextW(snap, &mut e) != 0;
            }
            CloseHandle(snap);
        }
        log("update", &format!("waited {} ms for the previous copy to close", started.elapsed().as_millis()));
    }
}

/// Deletes the exe a previous update replaced.
pub fn remove_old_exe() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(exe.with_extension("exe.old"));
    }
}

#[cfg(test)]
mod tests {
    use super::signature_ok;

    // made with the real release key (scripts/update-key.mjs) over version 1.2.3 and sha "a"×64
    const SIG: &str = "QetSFWi4aTRS+TOaACTTw99KPYlNZbRZCTTaSQq/wqdVvwpyazeX+nqh5CsyUYsbHIkVxNHsXK7a0i4apzQ6Ag==";

    #[test]
    fn accepts_a_release_signature() {
        assert!(signature_ok("1.2.3", &"a".repeat(64), SIG));
    }

    #[test]
    fn rejects_other_versions_files_and_junk() {
        assert!(!signature_ok("1.2.4", &"a".repeat(64), SIG));
        assert!(!signature_ok("1.2.3", &"b".repeat(64), SIG));
        assert!(!signature_ok("1.2.3", &"a".repeat(64), "not base64!"));
        assert!(!signature_ok("1.2.3", &"a".repeat(64), ""));
    }
}
