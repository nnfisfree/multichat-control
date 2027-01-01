// no console window in release builds

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod appversion;
mod auth;
mod diagnostics;
mod kick;
mod panel;
mod paths;
mod placement;
mod raid;
mod secrets;
mod sitelogin;
mod sockets;
mod storage;
mod tiktok;
mod updater;
mod webview2;
mod window;
mod wobble;
mod youtube;

use serde::Serialize;
use tauri::{Emitter, WebviewUrl, WebviewWindowBuilder};

// These replace Tauri's defaults. Never add --in-process-gpu, unless you enjoy blank dropdowns (WebView2 158).

pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
    --disable-background-timer-throttling --disable-renderer-backgrounding \
    --disable-backgrounding-occluded-windows --renderer-process-limit=1 \
    --disk-cache-size=52428800";

// a debugging port for dev builds only

pub fn browser_args() -> String {
    match std::env::var("NNF_DEBUG_PORT") {
        Ok(port) if cfg!(debug_assertions) && port.chars().all(|c| c.is_ascii_digit()) => format!("{BROWSER_ARGS} --remote-debugging-port={port}"),
        _ => BROWSER_ARGS.to_string(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    demo: bool,

    // Hype Trains and Piñatas in the demo, for screenshots

    demo_hype: bool,
    version: String,
    data_dir: String,

    // the Store does its own updates

    store: bool,
}

#[tauri::command]
fn app_info(app: tauri::AppHandle) -> AppInfo {
    AppInfo {
        demo: std::env::args().any(|a| a == "--demo"),
        demo_hype: std::env::args().any(|a| a == "--hype"),
        version: app.package_info().version.to_string(),
        data_dir: paths::data_dir().to_string_lossy().into_owned(),
        store: paths::store_package().is_some(),
    }
}

fn main() {

    // after an update, wait for the old copy or the one-copy rule closes this one

    updater::wait_for_previous();

    // no WebView2, no window: say so and offer the installer

    if !webview2::ensure() {
        return;
    }
    let result = tauri::Builder::default()

        // a second launch only brings up the open window

        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::show(app);
            let _ = app.emit("app:second-instance", ());
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            updater::remove_old_exe();
            paths::trim_disk();
            let main = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("MultichatControl")
                .inner_size(1000.0, 780.0)
                .min_inner_size(420.0, 420.0)
                .decorations(false)

                // OBS only captures this well when the class name has "Chrome" in it.

                .window_classname("MultichatControl_Chrome_Window")

                // hidden until it's back in its old spot, so it doesn't jump

                .visible(false)
                .data_directory(paths::webview_dir())

                // the font list in Settings, without asking every time

                .on_permission_request(|_, kind| match kind {
                    tauri::webview::PermissionKind::LocalFonts => tauri::webview::PermissionResponse::Allow,
                    _ => tauri::webview::PermissionResponse::Default,
                })
                .additional_browser_args(&browser_args())
                .build()?;
            placement::restore(&main);
            window::watch_close(&main);
            wobble::install(&main);

            // show the window anyway if the page never reports back

            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(4));
                window::first_show(&handle);
                std::thread::sleep(std::time::Duration::from_millis(800));
                window::reveal(&handle);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            window::app_ready,
            window::app_painted,
            storage::file_read,
            storage::file_write,
            storage::file_append,
            storage::file_remove,
            storage::folder_list,
            storage::history_clear,
            storage::log_line,
            storage::sb_logs_open,
            diagnostics::diagnostics_info,
            secrets::secret_state,
            secrets::secret_save,
            auth::api_request,
            auth::net_fetch,
            auth::auth_login,
            auth::auth_set_token,
            auth::auth_cancel,
            auth::auth_logout,
            auth::logins_reset,
            auth::auth_state,
            auth::built_in_logins,
            auth::socket_token,
            auth::obs_auth,
            auth::sb_auth,
            auth::slobs_auth,
            appversion::stream_app_version,
            sitelogin::site_login,
            sitelogin::streamlabs_fetch,
            kick::kick_via_page,
            kick::kick_json_via_page,
            youtube::youtube_stream_start,
            youtube::youtube_stream_stop,
            tiktok::tiktok_room,
            tiktok::tiktok_key,
            tiktok::tiktok_connect,
            tiktok::tiktok_disconnect,
            window::window_opacity,
            window::window_corners,
            window::window_on_top,
            wobble::window_wobble,
            sockets::ws_open,
            sockets::ws_send,
            sockets::ws_close,
            panel::panel_show,
            panel::panel_hide,
            panel::panel_find,
            panel::panel_reload,
            panel::panel_states,
            raid::raid_page,
            raid::raid_now,
            window::window_to_tray,
            window::window_close,
            window::app_quitting,
            window::app_exit,
            updater::update_state,
            updater::update_check,
            updater::update_start,
            updater::update_download,
            updater::update_install,
            updater::update_open_page,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = result {
        webview2::failed(&e.to_string());
    }
}
