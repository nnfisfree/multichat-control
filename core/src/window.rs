// The engine decides what closing does, Rust only asks and does it.

use crate::placement;
use crate::storage::log;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WindowEvent};

const MIN_OPACITY: f64 = 0.05;
const TRAY_ID: &str = "main-tray";

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

// First shown but cloaked, so nobody sees a blank window. WebView2 doesn't paint a hidden one.

static FIRST_SHOWN: AtomicBool = AtomicBool::new(false);
static REVEALED: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
fn cloak(w: &WebviewWindow, on: bool) {
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_CLOAK};
    if let Ok(h) = w.hwnd() {
        let v: i32 = on as i32;
        unsafe { DwmSetWindowAttribute(h.0 as _, DWMWA_CLOAK as u32, &v as *const i32 as _, 4) };
    }
}

#[cfg(not(windows))]
fn cloak(_: &WebviewWindow, _: bool) {}

// 0 square, 1 small, 2 round

static CORNERS: AtomicU8 = AtomicU8::new(0);

// at 96 DPI

pub fn corner_radius() -> f32 {
    match CORNERS.load(Ordering::Relaxed) {
        1 => 4.0,
        2 => 8.0,
        _ => 0.0,
    }
}

// Windows 11 would round it and add a grey border. Windows 10 ignores both.

#[cfg(windows)]
fn apply_corners(w: &WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND, DWMWCP_ROUNDSMALL};
    if let Ok(h) = w.hwnd() {
        let v: i32 = match CORNERS.load(Ordering::Relaxed) {
            1 => DWMWCP_ROUNDSMALL,
            2 => DWMWCP_ROUND,
            _ => DWMWCP_DONOTROUND,
        };
        unsafe { DwmSetWindowAttribute(h.0 as _, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &v as *const i32 as _, 4) };
        let none: u32 = DWMWA_COLOR_NONE;
        unsafe { DwmSetWindowAttribute(h.0 as _, DWMWA_BORDER_COLOR as u32, &none as *const u32 as _, 4) };
    }
}

#[cfg(not(windows))]
fn apply_corners(_: &WebviewWindow) {}

#[tauri::command]
pub fn window_corners(app: AppHandle, level: u8) {
    CORNERS.store(level.min(2), Ordering::Relaxed);
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            apply_corners(&w);
        }
    });
}

static ON_TOP: AtomicBool = AtomicBool::new(false);

pub fn on_top() -> bool {
    ON_TOP.load(Ordering::Relaxed)
}

#[tauri::command]
pub fn window_on_top(app: AppHandle, enabled: bool) {
    ON_TOP.store(enabled, Ordering::Relaxed);
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            let visible = w.is_visible().unwrap_or(false);
            if let Err(e) = w.set_always_on_top(enabled) {
                log("window", &format!("always on top failed: {e}"));
            }

            // Tauri has its own idea of the visibility, see set_shown

            if visible {
                set_shown(&w, true);
            }
        }

        // last, so an open login window ends up in front

        crate::sitelogin::set_on_top(&handle, enabled);
    });
}

// shown but still cloaked, only the first call counts

pub fn first_show(app: &AppHandle) {
    if FIRST_SHOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            if !REVEALED.load(Ordering::SeqCst) {
                cloak(&w, true);
            }
            apply_corners(&w);
            let _ = w.show();
            crate::placement::shown(&w);
            apply_opacity(&w);
        }
    });
}

// only the first call counts

pub fn reveal(app: &AppHandle) {
    if REVEALED.swap(true, Ordering::SeqCst) {
        return;
    }
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            cloak(&w, false);
        }
    });
}

#[tauri::command]
pub fn app_ready(app: AppHandle) {
    first_show(&app);
}

#[tauri::command]
pub fn app_painted(app: AppHandle) {
    first_show(&app);
    reveal(&app);
}

pub fn show(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            let _ = w.unminimize();
            set_shown(&w, true);
            let _ = w.set_focus();
            apply_opacity(&w);
        }
    });
}

// Tauri can lose track of this, and then show() and hide() do nothing. Main thread only.

fn set_shown(w: &WebviewWindow, visible: bool) {
    let flip = |v: bool| if v { w.show() } else { w.hide() };
    let _ = flip(visible);
    if w.is_visible().unwrap_or(visible) != visible {
        log("window", &format!("{} did nothing, so the window state was resynced", if visible { "show" } else { "hide" }));
        let _ = flip(!visible);
        let _ = flip(visible);
    }
}

// X, Alt+F4 and the taskbar all go to the engine

pub fn watch_close(window: &WebviewWindow) {
    let app = window.app_handle().clone();
    let win = window.clone();
    window.on_window_event(move |e| match e {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = app.emit("app:close-requested", ());
        }

        // maximizing drops the opacity flag, so set it again

        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            apply_opacity(&win);
            placement::changed(&win);
        }
        WindowEvent::Focused(_) => apply_opacity(&win),
        WindowEvent::Moved(_) => placement::changed(&win),
        _ => {}
    });
}

// kept so it can be set again when Windows drops it

static ALPHA: AtomicU8 = AtomicU8::new(255);

pub fn alpha() -> u8 {
    ALPHA.load(Ordering::Relaxed)
}

// never fully invisible

#[tauri::command]
pub fn window_opacity(app: AppHandle, value: f64) {
    let alpha = (value.clamp(MIN_OPACITY, 1.0) * 255.0).round() as u8;
    ALPHA.store(alpha, Ordering::Relaxed);
    if let Some(w) = main_window(&app) {
        apply_opacity(&w);
    }
}

// While it wobbles, the real window sits almost invisible under the snapshot and still takes clicks.

static VEILED: AtomicBool = AtomicBool::new(false);

fn apply_opacity(w: &WebviewWindow) {
    #[cfg(windows)]
    if let Ok(hwnd) = w.hwnd() {
        apply_alpha(hwnd.0 as isize);
    }
    #[cfg(not(windows))]
    let _ = w;
}

#[cfg(windows)]
pub fn veil(hwnd: isize, on: bool) {
    VEILED.store(on, Ordering::Relaxed);
    apply_alpha(hwnd);
}

#[cfg(windows)]
fn apply_alpha(hwnd: isize) {

    // 1 and not 0, or clicks go through it

    let alpha = if VEILED.load(Ordering::Relaxed) { 1 } else { ALPHA.load(Ordering::Relaxed) };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetLayeredWindowAttributes, GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED};
    let h = hwnd as windows_sys::Win32::Foundation::HWND;
    unsafe {
        let style = GetWindowLongPtrW(h, GWL_EXSTYLE);
        let layered = style & WS_EX_LAYERED as isize != 0;

        // at 100% make it a normal window again

        if alpha == 255 {
            if layered {
                SetWindowLongPtrW(h, GWL_EXSTYLE, style & !(WS_EX_LAYERED as isize));
            }
            return;
        }
        if !layered {
            SetWindowLongPtrW(h, GWL_EXSTYLE, style | WS_EX_LAYERED as isize);
        } else {
            let (mut key, mut current, mut flags) = (0u32, 0u8, 0u32);
            if GetLayeredWindowAttributes(h, &mut key, &mut current, &mut flags) != 0 && flags & LWA_ALPHA != 0 && current == alpha {
                return;
            }
        }
        SetLayeredWindowAttributes(h, 0, alpha, LWA_ALPHA);
    }
}

fn ensure_tray(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit", "Exit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &exit])?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("MultichatControl")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show(app),
            "exit" => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

// chat stays connected

#[tauri::command]
pub fn window_to_tray(app: AppHandle) -> Result<(), String> {
    ensure_tray(&app).map_err(|e| e.to_string())?;
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Some(w) = main_window(&handle) {
            set_shown(&w, false);
        }
    })
    .map_err(|e| e.to_string())
}

// exits anyway if the engine doesn't answer

pub fn request_quit(app: &AppHandle) {
    guard_quit(app);
    let _ = app.emit("app:quit", ());
}

// A few seconds and the process is gone, even if saving hangs.

fn guard_quit(app: &AppHandle) {
    static STARTED: AtomicBool = AtomicBool::new(false);
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        log("app", "exit (forced: shutting down took too long)");
        placement::flush();
        app.exit(0);
        std::thread::sleep(std::time::Duration::from_secs(2));
        std::process::exit(0);
    });
}

#[tauri::command]
pub fn app_quitting(app: AppHandle) {
    guard_quit(&app);
}

// same way as Alt+F4

#[tauri::command]
pub fn window_close(app: AppHandle) {
    log("app", "close button");
    let _ = app.emit("app:close-requested", ());
}

// Not inside the page's call, or the waiting page could hold it up.

#[tauri::command]
pub fn app_exit(app: AppHandle) {
    log("app", "exit");
    placement::flush();
    guard_quit(&app);
    std::thread::spawn(move || app.exit(0));
}
