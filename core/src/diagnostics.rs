//! What "Copy diagnostics" needs from this side: Windows and WebView2 versions and the end of app.log.
//! engine/diagnostics.ts takes the names out and turns it into text.

use serde::Serialize;
use std::io::{Read, Seek, SeekFrom};

const LOG_TAIL_BYTES: u64 = 256 * 1024;

#[derive(Serialize)]
pub struct Info {
    windows: String,
    webview2: String,
    log: String,
}

#[cfg(windows)]
fn windows_version() -> String {
    use crate::webview2::win::wide;
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let read = |name: &str| -> Option<String> {
        let (key, value) = (wide(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"), wide(name));
        let mut buf = [0u16; 64];
        let mut size = std::mem::size_of_val(&buf) as u32;
        let status = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, key.as_ptr(), value.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size) };
        (status == 0).then(|| String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(buf.len())]))
    };
    let build = read("CurrentBuildNumber").unwrap_or_default();
    // the registry still says "Windows 10" on 11, so go by the build number
    let name = if build.parse::<u32>().unwrap_or(0) >= 22_000 { "11" } else { "10" };
    format!("Windows {name} {} (build {build})", read("DisplayVersion").unwrap_or_default())
}

#[cfg(not(windows))]
fn windows_version() -> String {
    std::env::consts::OS.to_string()
}

fn log_tail() -> std::io::Result<String> {
    let mut f = std::fs::File::open(crate::paths::data_dir().join("logs").join("app.log"))?;
    let len = f.metadata()?.len();
    f.seek(SeekFrom::Start(len.saturating_sub(LOG_TAIL_BYTES)))?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf)?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

#[tauri::command]
pub fn diagnostics_info() -> Info {
    Info {
        windows: windows_version(),
        webview2: tauri::webview_version().unwrap_or_else(|_| "unknown".into()),
        log: log_tail().unwrap_or_default(),
    }
}
