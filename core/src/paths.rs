// Data sits in `user-data` next to the exe. The Store copy can't write there and uses its own folder.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const DATA_FOLDER: &str = "user-data";

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static STORE: OnceLock<Option<String>> = OnceLock::new();

// None for the portable exe, which is the same file as the Store's

pub fn store_package() -> Option<&'static str> {
    STORE
        .get_or_init(|| {
            #[cfg(windows)]
            {
                use windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
                let mut buf = [0u16; 256];
                let mut len = buf.len() as u32;

                // a plain exe gets APPMODEL_ERROR_NO_PACKAGE

                if unsafe { GetCurrentPackageFamilyName(&mut len, buf.as_mut_ptr()) } == 0 {
                    let end = buf.iter().position(|&c| c == 0).unwrap_or(len as usize);
                    return Some(String::from_utf16_lossy(&buf[..end]));
                }
            }
            None
        })
        .as_deref()
}

fn store_data_dir(family: &str) -> Option<PathBuf> {
    let dir = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Packages").join(family).join("LocalState");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

// dev builds use the project folder

pub fn exe_dir() -> PathBuf {
    if cfg!(debug_assertions) {
        return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn writable(dir: &PathBuf) -> bool {
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".write-test");
    let ok = std::fs::write(&probe, b"ok").is_ok();
    let _ = std::fs::remove_file(probe);
    ok
}

// Falls back to AppData when the exe sits somewhere read-only.

pub fn data_dir() -> &'static PathBuf {
    DATA_DIR.get_or_init(|| {

        // a throwaway folder for tests, dev builds only

        if let Some(dir) = std::env::var_os("NNF_DATA_DIR").filter(|_| cfg!(debug_assertions)) {
            let _ = std::fs::create_dir_all(&dir);
            return dir.into();
        }
        if let Some(dir) = store_package().and_then(store_data_dir) {
            return dir;
        }
        let hidden = if cfg!(debug_assertions) { "." } else { "" };
        let base = exe_dir();
        let dir = base.join(format!("{hidden}{DATA_FOLDER}"));
        if writable(&dir) {
            return dir;
        }
        let fallback = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("Multichat-Control");
        let _ = std::fs::create_dir_all(&fallback);
        fallback
    })
}

pub fn webview_dir() -> PathBuf {
    data_dir().join("webview")
}

// Skips locked files and never follows links. Returns the bytes freed.

fn wipe(path: &Path) -> u64 {
    let Ok(meta) = std::fs::symlink_metadata(path) else { return 0 };
    if meta.file_type().is_symlink() {
        let _ = std::fs::remove_dir(path).or_else(|_| std::fs::remove_file(path));
        return 0;
    }
    if !meta.is_dir() {
        return if std::fs::remove_file(path).is_ok() { meta.len() } else { 0 };
    }
    let mut freed = 0;
    if let Ok(entries) = std::fs::read_dir(path) {
        for entry in entries.flatten() {
            freed += wipe(&entry.path());
        }
    }

    // fails if something inside was locked, that's fine

    let _ = std::fs::remove_dir(path);
    freed
}

// Only caches. The logins live in other folders.

const PROFILE_CACHES: &[&str] = &["Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache"];
const BROWSER_CACHES: &[&str] = &["GrShaderCache", "ShaderCache", "GPUPersistentCache", "component_crx_cache", "Crashpad/reports"];

// WebView2 locks this file while it's open

fn profile_in_use(browser: &Path) -> bool {
    let lock = browser.join("lockfile");
    lock.exists() && std::fs::OpenOptions::new().write(true).open(&lock).is_err()
}

// returns the bytes freed

fn trim(data: &Path) -> u64 {
    let mut freed = wipe(&data.join("session"));
    let browser = data.join("webview").join("EBWebView");

    // right after an update the old copy may still be closing

    for _ in 0..50 {
        if !profile_in_use(&browser) {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    for name in BROWSER_CACHES {
        freed += wipe(&browser.join(name));
    }

    // there can be more than "Default"

    if let Ok(entries) = std::fs::read_dir(&browser) {
        for profile in entries.flatten().filter(|e| e.path().join("Preferences").is_file()) {
            for name in PROFILE_CACHES {
                freed += wipe(&profile.path().join(name));
            }
        }
    }
    freed
}

// The old Electron profile and WebView2's caches can grow to hundreds of MB.

pub fn trim_disk() {
    let started = std::time::Instant::now();
    let freed = trim(data_dir());
    if freed > 0 {
        crate::storage::log(
            "disk",
            &format!("cleared {:.1} MB of browser cache in {} ms", freed as f64 / 1_048_576.0, started.elapsed().as_millis()),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::os::windows::fs::OpenOptionsExt;

    fn put(path: PathBuf, bytes: usize) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, vec![b'x'; bytes]).unwrap();
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("nnf-trim-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn clears_caches_and_keeps_logins() {
        let data = scratch("keep");
        let browser = data.join("webview/EBWebView");
        let profile = browser.join("Default");
        put(profile.join("Preferences"), 10);

        // these have to stay

        let keep = [
            profile.join("Network/Cookies"),
            profile.join("Local Storage/leveldb/000003.log"),
            profile.join("IndexedDB/https_www.twitch.tv_0.indexeddb.leveldb/CURRENT"),
            profile.join("Login Data"),
            browser.join("Local State"),
            data.join("secrets.json"),
            data.join("settings.json"),
            data.join("chat-history/twitch.jsonl"),
        ];
        for f in &keep {
            put(f.clone(), 100);
        }

        // these have to go

        put(data.join("session/Partitions/x/Cache/data_1"), 1000);
        put(data.join("session/Local State"), 1000);
        put(profile.join("Cache/Cache_Data/f_000001"), 1000);
        put(profile.join("Code Cache/js/index"), 1000);
        put(profile.join("GPUCache/data_0"), 1000);
        put(browser.join("GrShaderCache/data_0"), 1000);
        put(browser.join("Crashpad/reports/dump.dmp"), 1000);
        put(browser.join("Crashpad/settings.dat"), 100);

        assert_eq!(trim(&data), 7000);
        for f in &keep {
            assert!(f.is_file(), "{} was removed", f.display());
        }
        assert!(!data.join("session").exists());
        assert!(!profile.join("Cache").exists());
        assert!(!profile.join("Code Cache").exists());
        assert!(!browser.join("Crashpad/reports").exists());
        assert!(browser.join("Crashpad/settings.dat").is_file());

        // nothing left the second time

        assert_eq!(trim(&data), 0);
        fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn locked_file_does_not_stop_the_rest() {
        let data = scratch("lock");
        let cache = data.join("webview/EBWebView/Default/Cache/Cache_Data");
        put(data.join("webview/EBWebView/Default/Preferences"), 10);
        put(cache.join("a"), 1000);
        put(cache.join("locked"), 500);
        put(cache.join("z"), 1000);

        // keep one file locked, like a WebView2 that's still closing

        let held = fs::OpenOptions::new().read(true).share_mode(0).open(cache.join("locked")).unwrap();
        assert_eq!(trim(&data), 2000);
        assert!(cache.join("locked").is_file());
        assert!(!cache.join("a").exists() && !cache.join("z").exists());
        drop(held);

        // the next start finishes the job

        assert_eq!(trim(&data), 500);
        assert!(!data.join("webview/EBWebView/Default/Cache").exists());
        fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn waits_for_a_closing_webview() {
        let data = scratch("wait");
        let browser = data.join("webview/EBWebView");
        put(browser.join("Default/Preferences"), 10);
        put(browser.join("Default/Cache/data_1"), 1000);
        put(browser.join("lockfile"), 0);
        let held = fs::OpenOptions::new().write(true).share_mode(0).open(browser.join("lockfile")).unwrap();
        assert!(profile_in_use(&browser));
        let t = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            drop(held);
        });
        let started = std::time::Instant::now();
        assert_eq!(trim(&data), 1000);
        assert!(started.elapsed().as_millis() >= 250);
        t.join().unwrap();
        assert!(!profile_in_use(&browser));
        fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn never_follows_a_junction_out() {
        let data = scratch("junction");
        let outside = scratch("outside");
        put(outside.join("precious.txt"), 100);
        put(data.join("webview/EBWebView/Default/Preferences"), 10);
        fs::create_dir_all(data.join("webview/EBWebView/Default/Cache")).unwrap();
        let link = data.join("webview/EBWebView/Default/Cache/link");
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J", &link.to_string_lossy().replace('/', "\\"), &outside.to_string_lossy().replace('/', "\\")])
            .output()
            .unwrap()
            .status
            .success();
        assert!(ok, "mklink /J failed");
        trim(&data);
        assert!(outside.join("precious.txt").is_file());
        assert!(!link.exists());
        fs::remove_dir_all(&data).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }
}
