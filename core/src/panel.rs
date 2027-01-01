// The rewards window: Twitch's and Kick's own popout chats, trimmed by the scripts in panel/. They can only ask us for a reload.

use crate::storage::log;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::webview::{PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Webview, WebviewUrl};
use tauri_plugin_opener::OpenerExt;

const MESSAGE_HOST: &str = "nnf-panel.invalid";
const PAGE_JS: &str = include_str!("panel/page.js");
const TWITCH_JS: &str = include_str!("panel/isolate.js");
const TWITCH_CSS: &str = include_str!("panel/isolate.css");
const KICK_JS: &str = include_str!("panel/kick.js");
const KICK_CSS: &str = include_str!("panel/kick.css");

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Site { Twitch, Kick }

impl Site {
    const ALL: [Site; 2] = [Site::Twitch, Site::Kick];

    fn key(self) -> &'static str {
        match self { Site::Twitch => "twitch", Site::Kick => "kick" }
    }

    fn name(self) -> &'static str {
        match self { Site::Twitch => "Twitch", Site::Kick => "Kick" }
    }

    fn label(self) -> &'static str {
        match self { Site::Twitch => "twitch-panel", Site::Kick => "kick-panel" }
    }

    fn popout(self, channel: &str) -> Option<url::Url> {
        match self {
            Site::Twitch => popout_url(channel),
            Site::Kick => {
                let ok = !channel.is_empty() && channel.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
                ok.then(|| url::Url::parse(&format!("https://kick.com/popout/{channel}/chat")).ok()).flatten()
            }
        }
    }

    fn allows(self, u: &url::Url) -> bool {
        match self {
            Site::Twitch => is_twitch(u),
            Site::Kick => is_kick(u) || is_kick_login(u),
        }
    }

    // the cookie that's only there while signed in

    fn login_cookie(self) -> (&'static str, &'static str) {
        match self { Site::Twitch => ("https://www.twitch.tv", "auth-token"), Site::Kick => ("https://kick.com", "session_token") }
    }

    fn script(self) -> String {
        let (js, css) = match self { Site::Twitch => (TWITCH_JS, TWITCH_CSS), Site::Kick => (KICK_JS, KICK_CSS) };
        let css = serde_json::to_string(css).unwrap_or_default();
        format!("(() => {{\n{PAGE_JS}\n{}\n}})()", js.replace("__NNF_CSS__", &css))
    }

    fn skin(self, c: &Colors) -> String {
        match self { Site::Twitch => skin_css(c), Site::Kick => kick_skin_css(c) }
    }
}

#[derive(Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Colors { window: String, base: String, alt: String, text: String, muted: String, accent: String, accent_hover: String, on_accent: String, line: String, #[serde(default)] round: f64 }

#[derive(Deserialize)]
pub struct Bounds { x: f64, y: f64, width: f64, height: f64, colors: Option<Colors> }

#[derive(Serialize)]
pub struct ActionResult { ok: bool, #[serde(skip_serializing_if = "Option::is_none")] message: Option<String> }

impl ActionResult {
    pub(crate) fn new(ok: bool, message: Option<String>) -> Self {
        Self { ok, message }
    }
}

#[derive(Serialize, Clone, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Seen { signed_in: Option<bool>, points: Option<String>, bits: Option<String> }

#[derive(Default)]
struct Panel {
    channel: String,
    shown: bool,
    loading: bool,
    skin: String,
    seen: Seen,
    query: String,
    reloads: Vec<Instant>,
    watching: bool,
}

fn panel(site: Site) -> &'static Mutex<Panel> {
    static P: std::sync::OnceLock<[Mutex<Panel>; 2]> = std::sync::OnceLock::new();
    &P.get_or_init(Default::default)[site as usize]
}

pub(crate) fn popout_url(channel: &str) -> Option<url::Url> {
    if channel.is_empty() || !channel.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return None;
    }
    url::Url::parse(&format!("https://www.twitch.tv/popout/{channel}/chat?darkpopout")).ok()
}

pub(crate) fn is_twitch(u: &url::Url) -> bool {
    u.scheme() == "https" && u.host_str().is_some_and(|h| h == "twitch.tv" || h.ends_with(".twitch.tv"))
}

fn is_kick(u: &url::Url) -> bool {
    u.scheme() == "https" && u.host_str().is_some_and(|h| h == "kick.com" || h.ends_with(".kick.com"))
}

// "continue with Google or Apple" on Kick's login

fn is_kick_login(u: &url::Url) -> bool {
    u.scheme() == "https" && matches!(u.host_str(), Some("accounts.google.com" | "appleid.apple.com"))
}

// no quotes, semicolons or braces, so nothing else gets into the page's CSS

fn safe(v: &str) -> bool {
    !v.is_empty() && v.len() <= 240 && v.chars().all(|c| c.is_ascii_alphanumeric() || "#(),.% -".contains(c))
}

// names taken from Twitch's dark theme

fn skin_css(c: &Colors) -> String {
    let all = [&c.window, &c.base, &c.alt, &c.text, &c.muted, &c.accent, &c.accent_hover, &c.on_accent, &c.line];
    if !all.iter().all(|v| safe(v)) {
        return String::new();
    }
    format!(
        ":root.tw-root--theme-dark, :root {{
  --color-background-body: {base} !important; --color-background-base: {base} !important;
  --color-background-alt: {alt} !important; --color-background-alt-2: {alt} !important; --color-background-float: {alt} !important;
  --color-text-base: {text} !important; --color-text-alt: {text} !important; --color-text-alt-2: {muted} !important;
  --color-border-base: {line} !important; --color-accent: {accent} !important;
  --color-text-link: {hover} !important; --color-text-link-hover: {hover} !important;
  --color-background-button-primary-default: {accent} !important; --color-background-button-primary-hover: {hover} !important; --color-background-button-primary-active: {accent} !important;
  --color-text-button-primary: {on} !important;
  --color-background-button-brand: {accent} !important; --color-background-button-brand-hover: {hover} !important; --color-text-button-brand: {on} !important;
  --color-background-button: {accent} !important; --color-background-button-hover: {hover} !important; --color-text-button: {on} !important;
  --color-text-button-text: {hover} !important;
}}
html.nnf-rewards, html.nnf-rewards body {{ background: {base} !important; }}
html.nnf-rewards [data-nnf=root] .reward-center__content {{ background: {window} !important; }}
#nnf-notice {{ background: {window} !important; color: {text} !important; }}
#nnf-notice button {{ background: {accent} !important; color: {on} !important; }}
#nnf-notice button:hover {{ background: {hover} !important; }}
",
        base = c.base, alt = c.alt, text = c.text, muted = c.muted, line = c.line, accent = c.accent,
        hover = c.accent_hover, on = c.on_accent, window = c.window
    )
}

// kick.css does the rest with these

fn kick_skin_css(c: &Colors) -> String {
    if ![&c.window, &c.alt, &c.text, &c.muted, &c.line].iter().all(|v| safe(v)) {
        return String::new();
    }
    format!(
        ":root {{ --nnf-window: {}; --nnf-alt: {}; --nnf-text: {}; --nnf-muted: {}; --nnf-line: {}; --nnf-round: {}; }}",
        c.window, c.alt, c.text, c.muted, c.line, c.round.clamp(0.0, 4.0)
    )
}

fn webview(app: &AppHandle, site: Site) -> Option<Webview> {
    app.get_webview(site.label())
}

fn js_text(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "''".into())
}

fn sync_page(w: &Webview, site: Site) {
    let (skin, signed, shown, query) = {
        let p = panel(site).lock().unwrap();
        (p.skin.clone(), p.seen.signed_in, p.shown, p.query.clone())
    };
    let signed = signed.map_or("null".to_string(), |b| b.to_string());
    let _ = w.eval(format!(
        "window.__nnfPanel && (window.__nnfPanel.skin({}), window.__nnfPanel.signedIn = {signed}, window.__nnfPanel.onScreen = {shown}, window.__nnfPanel.find && window.__nnfPanel.find({}))",
        js_text(&skin), js_text(&query)
    ));
}

// Two reloads per 30 s at most, then the page shows its Open button.

fn reload(app: &AppHandle, site: Site, reason: &str, user: bool) {
    let Some(w) = webview(app, site) else { return };
    let (url, shown, allowed) = {
        let mut p = panel(site).lock().unwrap();
        let now = Instant::now();
        p.reloads.retain(|t| now.duration_since(*t) < Duration::from_secs(30));
        let allowed = user || p.reloads.len() < 2;
        if allowed {
            p.reloads.push(now);
        }
        (site.popout(&p.channel), p.shown, allowed)
    };
    if !allowed {
        log("rewards", &format!("{}: not reloading ({reason}): already reloaded twice in 30 s, showing the Open button", site.name()));
        let _ = w.eval("window.__nnfPanel && window.__nnfPanel.pause && window.__nnfPanel.pause()");
        return;
    }
    log("rewards", &format!("{}: reloading: {reason}{}", site.name(), if shown { "" } else { " (panel hidden)" }));
    if let Some(u) = url {
        let _ = w.navigate(u);
    }
}

fn on_message(app: &AppHandle, site: Site, u: &url::Url) {
    let data: serde_json::Value = u.fragment()
        .map(|f| url::form_urlencoded::parse(format!("x={f}").as_bytes()).next().map(|(_, v)| v.into_owned()).unwrap_or_default())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if u.path() == "/reload" {
        let reason = data["reason"].as_str().unwrap_or("the page asked").chars().take(120).collect::<String>();
        let user = data["user"].as_bool().unwrap_or(false);
        let app = app.clone();

        // the webview is busy inside this callback

        tauri::async_runtime::spawn(async move { reload(&app, site, &reason, user) });
    }
}

// What the page shows, cut short because it's only text from a website.

fn shown_text(v: &serde_json::Value) -> Option<String> {
    let t: String = v.as_str()?.trim().chars().filter(|c| !c.is_control()).take(14).collect();
    (!t.is_empty()).then_some(t)
}

fn tell(app: &AppHandle, site: Site, seen: &Seen) {
    let _ = app.emit("panel:state", json!({ "platform": site.key(), "state": seen }));
}

// Reads the sign-in cookie and the balances. Own task, because that must not block the main thread.

fn watch(app: AppHandle, site: Site) {
    tauri::async_runtime::spawn(async move {
        let mut silent = 0;
        let (cookie_url, cookie_name) = site.login_cookie();
        let cookie_url = url::Url::parse(cookie_url).unwrap();
        loop {
            tokio::time::sleep(Duration::from_secs(2)).await;
            let Some(w) = webview(&app, site) else { continue };
            let cookies = w.cookies_for_url(cookie_url.clone()).unwrap_or_default();
            let now = cookies.iter().any(|c| c.name() == cookie_name && !c.value().is_empty());
            let (before, channel, seen) = {
                let mut p = panel(site).lock().unwrap();
                let before = p.seen.signed_in.replace(now);
                if !now {
                    p.seen.points = None;
                    p.seen.bits = None;
                }
                (before, p.channel.clone(), p.seen.clone())
            };
            if before != Some(now) {
                tell(&app, site, &seen);
                sync_page(&w, site);

                // signed in or out: start over with a fresh page

                if before.is_some() {
                    log("rewards", &format!("signed {} {}", if now { "in to" } else { "out of" }, site.name()));
                    if let Some(u) = site.popout(&channel) {
                        let _ = w.navigate(u);
                    }
                }
            }

            // the page froze, load it again

            if panel(site).lock().unwrap().loading {
                silent = 0;
                continue;
            }
            let (tx, rx) = tokio::sync::oneshot::channel::<String>();
            let tx = Mutex::new(Some(tx));
            let _ = w.eval_with_callback("(window.__nnfPanel && window.__nnfPanel.report) ? window.__nnfPanel.report() : null", move |answer| {
                if let Some(t) = tx.lock().unwrap().take() {
                    let _ = t.send(answer);
                }
            });
            if let Ok(Ok(answer)) = tokio::time::timeout(Duration::from_millis(1500), rx).await {
                silent = 0;
                let v: serde_json::Value = serde_json::from_str(&answer).unwrap_or_default();
                if now && v.is_object() {
                    let changed = {
                        let mut p = panel(site).lock().unwrap();
                        let fresh = Seen { signed_in: p.seen.signed_in, points: shown_text(&v["points"]).or(p.seen.points.clone()), bits: shown_text(&v["bits"]).or(p.seen.bits.clone()) };
                        (fresh != p.seen).then(|| { p.seen = fresh.clone(); fresh })
                    };
                    if let Some(seen) = changed {
                        tell(&app, site, &seen);
                    }
                }
            } else {
                silent += 1;
                if silent >= 4 {
                    silent = 0;
                    reload(&app, site, "the page stopped answering", false);
                }
            }
        }
    });
}

#[tauri::command]
pub async fn panel_show(app: AppHandle, platform: Site, bounds: Bounds, channel: Option<String>) -> ActionResult {
    let site = platform;
    for other in Site::ALL.into_iter().filter(|s| *s != site) {
        hide(&app, other);
    }
    let channel = channel.unwrap_or_default();
    let Some(url) = site.popout(&channel) else {
        return ActionResult { ok: false, message: Some(format!("Log in to {} first, so the app knows which channel to open.", site.name())) };
    };
    let rect = Rect { position: LogicalPosition::new(bounds.x, bounds.y).into(), size: LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)).into() };
    let skin = bounds.colors.as_ref().map(|c| site.skin(c)).unwrap_or_default();
    let (first_show, skin_changed, channel_changed) = {
        let mut p = panel(site).lock().unwrap();
        let first = !p.shown;
        let skin_changed = p.skin != skin;
        let channel_changed = p.channel != channel;
        p.shown = true;
        p.skin = skin;
        p.channel = channel;
        (first, skin_changed, channel_changed)
    };

    let w = match webview(&app, site) {
        Some(w) => w,
        None => {
            let Some(main) = app.get_window("main") else { return ActionResult { ok: false, message: Some("Window is closed.".into()) } };
            let nav_app = app.clone();
            let win_app = app.clone();
            let builder = WebviewBuilder::new(site.label(), WebviewUrl::External(url.clone()))

                // same data folder as the main window, keeps the app portable

                .data_directory(crate::paths::webview_dir())
                .additional_browser_args(&crate::browser_args())
                .initialization_script(site.script())
                .on_navigation(move |u| {
                    if u.host_str() == Some(MESSAGE_HOST) {
                        on_message(&nav_app, site, u);
                        return false;
                    }
                    if site.allows(u) {
                        return true;
                    }

                    // other sites open in the browser

                    if u.scheme() == "https" {
                        let _ = nav_app.opener().open_url(u.as_str(), None::<&str>);
                    }
                    false
                })
                .on_new_window(move |u, _| {
                    if site == Site::Kick && is_kick_login(&u) {
                        return tauri::webview::NewWindowResponse::Allow;
                    }

                    // so do the site's own popups, like buying Bits

                    if u.scheme() == "https" {
                        let _ = win_app.opener().open_url(u.as_str(), None::<&str>);
                    }
                    tauri::webview::NewWindowResponse::Deny
                })
                .on_page_load(move |w, payload| {
                    let finished = payload.event() == PageLoadEvent::Finished;
                    panel(site).lock().unwrap().loading = !finished;
                    if finished {
                        sync_page(&w, site);
                    }
                });
            match main.add_child(builder, rect.position, rect.size) {
                Ok(w) => {
                    let mut p = panel(site).lock().unwrap();
                    if !p.watching {
                        p.watching = true;
                        drop(p);
                        watch(app.clone(), site);
                    }
                    w
                }
                Err(e) => return ActionResult { ok: false, message: Some(format!("Could not open the panel: {e}")) },
            }
        }
    };
    let _ = w.set_bounds(rect);
    #[cfg(windows)]
    if let Some(main) = app.get_window("main") {
        if let Ok(h) = main.hwnd() {
            clip_webviews(h.0 as isize);
        }
    }
    if channel_changed && !first_show {
        let _ = w.navigate(url);
    }
    if first_show {
        let _ = w.show();

        // the page sometimes closes its panel, so open it again

        let _ = w.eval("window.__nnfPanel && window.__nnfPanel.open && window.__nnfPanel.open()");
    }
    if first_show || skin_changed {
        sync_page(&w, site);
    }
    ActionResult { ok: true, message: None }
}

// Since WebView2 158 the chat paints over the panel without this. WS_CLIPCHILDREN slows opacity down.

#[cfg(windows)]
fn clip_webviews(top: isize) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetWindow, GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_STYLE, GW_CHILD, GW_HWNDNEXT,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_CLIPSIBLINGS,
    };
    let clip = WS_CLIPSIBLINGS as isize;
    unsafe {
        let mut child = GetWindow(top as _, GW_CHILD);
        while !child.is_null() {
            let mut name = [0u16; 32];
            let n = GetClassNameW(child, name.as_mut_ptr(), name.len() as i32);
            let style = GetWindowLongPtrW(child, GWL_STYLE);
            if String::from_utf16_lossy(&name[..n.max(0) as usize]) == "WRY_WEBVIEW" && style & clip == 0 {
                SetWindowLongPtrW(child, GWL_STYLE, style | clip);
                SetWindowPos(child, std::ptr::null_mut(), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            }
            child = GetWindow(child, GW_HWNDNEXT);
        }
    }
}

fn hide(app: &AppHandle, site: Site) {
    panel(site).lock().unwrap().shown = false;
    if let Some(w) = webview(app, site) {
        let _ = w.hide();
        sync_page(&w, site);
    }
}

#[tauri::command]
pub async fn panel_hide(app: AppHandle) {
    for site in Site::ALL {
        hide(&app, site);
    }
}

#[tauri::command]
pub async fn panel_find(app: AppHandle, platform: Site, text: String) {
    let text: String = text.chars().take(60).collect();
    panel(platform).lock().unwrap().query = text.clone();
    if let Some(w) = webview(&app, platform) {
        let _ = w.eval(format!("window.__nnfPanel && window.__nnfPanel.find && window.__nnfPanel.find({})", js_text(&text)));
    }
}

#[tauri::command]
pub async fn panel_reload(app: AppHandle, platform: Site) {
    reload(&app, platform, "you pressed Reload", true);
}

pub fn close(app: &AppHandle) {
    for site in Site::ALL {
        let mut p = panel(site).lock().unwrap();
        p.channel.clear();
        p.query.clear();
        p.shown = false;
        p.seen = Seen::default();
        drop(p);
        if let Some(w) = webview(app, site) {
            let _ = w.close();
        }
    }
}

#[tauri::command]
pub fn panel_states() -> serde_json::Value {
    let seen = |s: Site| panel(s).lock().unwrap().seen.clone();
    json!({ "twitch": seen(Site::Twitch), "kick": seen(Site::Kick) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_panel_stays_on_its_own_site() {
        let u = |s: &str| url::Url::parse(s).unwrap();
        assert!(Site::Kick.allows(&u("https://kick.com/popout/someone/chat")));
        assert!(Site::Kick.allows(&u("https://accounts.google.com/o/oauth2/auth")));
        assert!(!Site::Kick.allows(&u("https://notkick.com/")));
        assert!(!Site::Kick.allows(&u("http://kick.com/")));
        assert!(!Site::Twitch.allows(&u("https://kick.com/")));
    }

    #[test]
    fn only_real_channel_names_open() {
        assert!(Site::Kick.popout("some-one_1").is_some());
        for bad in ["", "a/b", "a?b", "a#b", "../x"] {
            assert!(Site::Kick.popout(bad).is_none() && Site::Twitch.popout(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn scripts_get_their_css() {
        for s in Site::ALL {
            assert!(!s.script().contains("__NNF_CSS__"));
        }
    }
}
